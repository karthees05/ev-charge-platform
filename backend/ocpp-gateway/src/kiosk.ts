import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Database, Sql } from "./database";
import { Platform } from "./platform";
import { CommandGateway } from "./commands";
import { costPence, ProtocolError } from "./protocol";
export class KioskError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export class Kiosk {
  constructor(
    private db: Database,
    private platform: Platform,
    private gateway: CommandGateway,
    private chargerId: string,
  ) {}
  async chargers() {
    const overview = await this.platform.overview();
    const reservations = (
      await this.db.query(
        "SELECT charger_id FROM payments WHERE state='authorised' AND (expires_at>now() OR EXISTS (SELECT 1 FROM sessions WHERE payment_id=payments.id AND stopped_at IS NULL))",
      )
    ).rows.map((p) => p.charger_id);
    return {
      mode: "simulation",
      holdPence: 2000,
      tariff: overview.tariffs[0],
      chargers: overview.chargers
        .filter((c) => c.id === this.chargerId)
        .map((c) => ({
          id: c.id,
          connectorId: 1,
          name: c.model ?? "AC charging point",
          status:
            reservations.includes(c.id) &&
            ["Available", "Preparing"].includes(c.status)
              ? "Reserved"
              : c.status,
          online: c.online && this.gateway.connected(c.id),
          available:
            !reservations.includes(c.id) &&
            c.online &&
            this.gateway.connected(c.id) &&
            ["Available", "Preparing"].includes(c.status),
        })),
    };
  }
  async create(chargerId: string, rate: number, currency: string) {
    if (chargerId !== this.chargerId)
      throw new KioskError(404, "Charger is not assigned to this kiosk");
    const tariff = (
      await this.db.query("SELECT * FROM tariffs WHERE id='pilot-ac'")
    ).rows[0];
    if (tariff.pence_per_kwh !== rate || tariff.currency !== currency)
      throw new KioskError(
        409,
        "The tariff changed. Refresh and agree to the new price.",
      );
    const token = randomBytes(32).toString("hex"),
      id = randomUUID();
    await this.db.query(
      "INSERT INTO kiosk_visits(id,token_hash,charger_id,tariff_pence,currency) VALUES($1,$2,$3,$4,$5)",
      [id, hash(token), chargerId, rate, currency],
    );
    return { token, visit: await this.view(token, id) };
  }
  private async visit(sql: Sql, token: string, id: string, lock = false) {
    // All writes use the station lock first, matching Platform's lock order.
    if (lock)
      await sql.query("SELECT id FROM chargers WHERE id=$1 FOR UPDATE", [
        this.chargerId,
      ]);
    const visit = (
      await sql.query(
        `SELECT * FROM kiosk_visits WHERE id=$1 AND token_hash=$2 AND detached=false AND expires_at>now()${lock ? " FOR UPDATE" : ""}`,
        [id, hash(token)],
      )
    ).rows[0];
    if (!visit)
      throw new KioskError(401, "This customer visit has ended. Start again.");
    return visit;
  }
  async view(token: string, id: string) {
    const v = await this.visit(this.db, token, id);
    const payment = v.payment_id
      ? (
          await this.db.query("SELECT * FROM payments WHERE id=$1", [
            v.payment_id,
          ])
        ).rows[0]
      : null;
    const session = payment
      ? (
          await this.db.query("SELECT * FROM sessions WHERE payment_id=$1", [
            payment.id,
          ])
        ).rows[0]
      : null;
    const commands = (
      await this.db.query(
        "SELECT action,state,requested_at,detail FROM kiosk_commands WHERE visit_id=$1 ORDER BY requested_at",
        [id],
      )
    ).rows;
    for (const cmd of commands)
      if (
        cmd.state === "sent" &&
        Date.now() - new Date(cmd.requested_at).getTime() > 10000
      ) {
        cmd.state = "uncertain";
        cmd.detail =
          "The station response could not be confirmed. Check the vehicle before leaving.";
      }
    const start = commands.find((c) => c.action === "start"),
      stop = commands.find((c) => c.action === "stop");
    let state = payment ? "authorised" : "selected";
    if (start && ["sent", "accepted", "uncertain"].includes(start.state))
      state = "starting";
    if (session)
      state = session.stopped_at
        ? "completed"
        : stop && ["sent", "accepted", "uncertain"].includes(stop.state)
          ? "stopping"
          : "charging";
    if (!session && payment?.state === "released") state = "released";
    if (
      !session &&
      payment &&
      new Date(payment.expires_at).getTime() < Date.now()
    )
      state = "expired";
    const charger = (
      await this.db.query("SELECT * FROM chargers WHERE id=$1", [v.charger_id])
    ).rows[0];
    const energy = session ? session.meter_last - session.meter_start : 0;
    const fresh =
      session &&
      charger.telemetry_at &&
      new Date(charger.telemetry_at) >= new Date(session.started_at) &&
      Date.now() - new Date(charger.telemetry_at).getTime() < 30000;
    return {
      id: v.id,
      mode: "simulation",
      chargerId: v.charger_id,
      connectorId: 1,
      state,
      tariffPence: v.tariff_pence,
      currency: v.currency,
      holdPence: payment?.hold_pence ?? 2000,
      paymentState: payment?.state ?? null,
      capturedPence: payment?.captured_pence ?? null,
      energyWh: energy,
      estimatedPence: costPence(energy, v.tariff_pence),
      costPence: session?.cost_pence ?? null,
      startedAt: session?.started_at ?? null,
      stoppedAt: session?.stopped_at ?? null,
      powerKw: fresh ? (charger.telemetry?.powerKw ?? null) : null,
      online: this.gateway.connected(v.charger_id),
      commands,
    };
  }
  async authorise(token: string, id: string, outcome: "approved" | "declined") {
    await this.db.transaction(async (sql) => {
      const v = await this.visit(sql, token, id, true);
      if (v.payment_id) return;
      if (outcome === "declined")
        throw new KioskError(
          402,
          "Simulated payment declined. No hold was created. Try again.",
        );
      if (!this.gateway.connected(v.charger_id))
        throw new KioskError(
          409,
          "The charger is disconnected. No hold was created.",
        );
      const tariff = (
        await sql.query("SELECT * FROM tariffs WHERE id='pilot-ac' FOR SHARE")
      ).rows[0];
      if (
        tariff.pence_per_kwh !== v.tariff_pence ||
        tariff.currency !== v.currency
      )
        throw new KioskError(
          409,
          "The tariff changed. End this visit and agree to the new price.",
        );
      const p = await this.platform.authoriseWithin(
        sql,
        v.charger_id,
        `kiosk-${id}`,
        2000,
      );
      await sql.query("UPDATE kiosk_visits SET payment_id=$2 WHERE id=$1", [
        id,
        p.id,
      ]);
    });
    return this.view(token, id);
  }
  async request(token: string, id: string, action: "start" | "stop") {
    const command = await this.db.transaction(async (sql) => {
      const v = await this.visit(sql, token, id, true);
      if (!v.payment_id)
        throw new KioskError(
          409,
          "Authorise payment before requesting charging.",
        );
      const payment = (
        await sql.query("SELECT * FROM payments WHERE id=$1", [v.payment_id])
      ).rows[0];
      const session = (
        await sql.query("SELECT * FROM sessions WHERE payment_id=$1", [
          v.payment_id,
        ])
      ).rows[0];
      if (action === "start" && session) return null;
      if (action === "stop" && session?.stopped_at) return null;
      if (action === "stop" && !session)
        throw new KioskError(
          409,
          "No confirmed transaction exists to stop. Check the station.",
        );
      const old = (
        await sql.query(
          "SELECT * FROM kiosk_commands WHERE visit_id=$1 AND action=$2",
          [id, action],
        )
      ).rows[0];
      if (old && old.state !== "rejected") return null; // Unknown/accepted outcomes are never blindly resent.
      if (!this.gateway.connected(v.charger_id))
        throw new KioskError(
          409,
          "The charger is disconnected. Check the vehicle; your session may still be running.",
        );
      if (action === "start") {
        const charger = (
          await sql.query("SELECT * FROM chargers WHERE id=$1", [v.charger_id])
        ).rows[0];
        if (
          payment.state !== "authorised" ||
          new Date(payment.expires_at) < new Date() ||
          !["Available", "Preparing"].includes(charger.status)
        )
          throw new KioskError(
            409,
            "The authorisation expired or the charger is unavailable.",
          );
      }
      const commandId = randomUUID();
      await sql.query(
        `INSERT INTO kiosk_commands(id,visit_id,action,state) VALUES($1,$2,$3,'sent') ON CONFLICT(visit_id,action) DO UPDATE SET id=$1,state='sent',requested_at=now(),detail=NULL`,
        [commandId, id, action],
      );
      return {
        id: commandId,
        charger: v.charger_id,
        payload:
          action === "start"
            ? { connectorId: 1, idTag: payment.id_tag }
            : { transactionId: session.id },
        ocpp:
          action === "start"
            ? "RemoteStartTransaction"
            : "RemoteStopTransaction",
      };
    });
    if (command) {
      try {
        const response = await this.gateway.send(
          command.charger,
          command.ocpp,
          command.payload,
          command.id,
        );
        const state =
          response.status === "Accepted"
            ? "accepted"
            : response.status === "Rejected"
              ? "rejected"
              : "uncertain";
        await this.db.query(
          "UPDATE kiosk_commands SET state=$2,detail=$3 WHERE id=$1",
          [
            command.id,
            state,
            state === "accepted"
              ? null
              : state === "rejected"
                ? "The charger rejected the request. You may retry or end your visit."
                : "The charger response is unknown. Check the vehicle.",
          ],
        );
      } catch {
        await this.db.query(
          "UPDATE kiosk_commands SET state='uncertain',detail=$2 WHERE id=$1",
          [
            command.id,
            "No station confirmation was received. Do not assume charging started or stopped. Check the vehicle.",
          ],
        );
      }
    }
    return this.view(token, id);
  }
  async reset(token: string, id: string) {
    await this.db.transaction(async (sql) => {
      const v = await this.visit(sql, token, id, true);
      if (v.payment_id) {
        const active = (
          await sql.query("SELECT id FROM sessions WHERE payment_id=$1", [
            v.payment_id,
          ])
        ).rows.length;
        const start = (
          await sql.query(
            "SELECT state FROM kiosk_commands WHERE visit_id=$1 AND action='start'",
            [id],
          )
        ).rows[0];
        if (!active && (!start || start.state === "rejected"))
          await sql.query(
            "UPDATE payments SET state='released' WHERE id=$1 AND state='authorised'",
            [v.payment_id],
          );
      }
      await sql.query("UPDATE kiosk_visits SET detached=true WHERE id=$1", [
        id,
      ]);
    });
    return {
      cleared: true,
      message:
        "Kiosk controls cleared. Active or unconfirmed charging is not stopped by this action.",
    };
  }
  async receipt(token: string, id: string) {
    const v = await this.view(token, id);
    if (v.state !== "completed")
      throw new KioskError(
        409,
        "The final station meter reading is required before a receipt is available.",
      );
    return {
      reference: `SIM-${v.id}`,
      mode: "simulation",
      chargerId: v.chargerId,
      connectorId: 1,
      startedAt: v.startedAt,
      stoppedAt: v.stoppedAt,
      energyWh: v.energyWh,
      tariffPence: v.tariffPence,
      currency: v.currency,
      costPence: v.costPence,
      capturedPence: v.capturedPence,
      paymentState: v.paymentState,
      holdPence: v.holdPence,
      releasedPence:
        v.paymentState === "captured" ? v.holdPence - v.capturedPence : 0,
      notice:
        "SIMULATED PAYMENT — no money collected. Not a VAT invoice. Review-required payments have not been captured.",
    };
  }
}
