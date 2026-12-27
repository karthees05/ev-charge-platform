import { randomUUID } from "node:crypto";
import { Database, Sql } from "./database";
import { costPence, energyWh, ProtocolError, validate } from "./protocol";

export class Platform {
  constructor(public db: Database) {}
  async authorise(chargerId: string, key: string, holdPence: number) {
    return this.db.transaction((sql) =>
      this.authoriseWithin(sql, chargerId, key, holdPence),
    );
  }
  async authoriseWithin(
    sql: Sql,
    chargerId: string,
    key: string,
    holdPence: number,
  ) {
    const charger = (
      await sql.query("SELECT * FROM chargers WHERE id=$1 FOR UPDATE", [
        chargerId,
      ])
    ).rows[0];
    if (!charger)
      throw new ProtocolError("PropertyConstraintViolation", "Unknown charger");
    const previous = (
      await sql.query("SELECT * FROM payments WHERE idempotency_key=$1", [key])
    ).rows[0];
    if (previous) {
      if (
        previous.charger_id !== chargerId ||
        previous.hold_pence !== holdPence
      )
        throw new ProtocolError(
          "PropertyConstraintViolation",
          "Idempotency key reused with different input",
        );
      return previous;
    }
    await sql.query(
      `UPDATE payments SET state='released' WHERE charger_id=$1 AND state='authorised' AND expires_at < now() AND NOT EXISTS (SELECT 1 FROM sessions WHERE payment_id=payments.id)`,
      [chargerId],
    );
    const busy = (
      await sql.query(
        `SELECT id FROM payments WHERE charger_id=$1 AND state='authorised'`,
        [chargerId],
      )
    ).rows.length;
    if (
      busy ||
      !["Available", "Preparing"].includes(charger.status) ||
      !charger.last_seen ||
      Date.now() - new Date(charger.last_seen).getTime() > 180000
    )
      throw new ProtocolError(
        "PropertyConstraintViolation",
        "Charger is unavailable or already reserved",
      );
    const tariff = (
      await sql.query("SELECT * FROM tariffs WHERE id='pilot-ac'")
    ).rows[0];
    return (
      await sql.query(
        `INSERT INTO payments(id,charger_id,id_tag,state,hold_pence,tariff_pence,currency,expires_at,idempotency_key)
        VALUES ($1,$2,$3,'authorised',$4,$5,$6,now()+interval '15 minutes',$7) RETURNING *`,
        [
          randomUUID(),
          chargerId,
          randomUUID().replaceAll("-", "").slice(0, 20),
          holdPence,
          tariff.pence_per_kwh,
          tariff.currency,
          key,
        ],
      )
    ).rows[0];
  }
  async call(
    chargerId: string,
    messageId: string,
    action: string,
    body: unknown,
  ): Promise<unknown[]> {
    try {
      return await this.db.transaction(async (sql) => {
        const charger = (
          await sql.query("SELECT id FROM chargers WHERE id=$1 FOR UPDATE", [
            chargerId,
          ])
        ).rows[0];
        if (!charger)
          throw new ProtocolError("SecurityError", "Unknown charger");
        const request = [action, body];
        const prior = (
          await sql.query(
            "SELECT * FROM ocpp_messages WHERE charger_id=$1 AND message_id=$2",
            [chargerId, messageId],
          )
        ).rows[0];
        if (prior) {
          // PostgreSQL normalises jsonb key order; compare structurally rather than as serialised text.
          const same = (
            await sql.query(
              "SELECT request=$3::jsonb AS same FROM ocpp_messages WHERE charger_id=$1 AND message_id=$2",
              [chargerId, messageId, JSON.stringify(request)],
            )
          ).rows[0].same;
          if (!same)
            throw new ProtocolError(
              "ProtocolError",
              "Message ID reused with different input",
            );
          return prior.response;
        }
        const payload = validate(action, body);
        const response = [
          3,
          messageId,
          await this.dispatch(sql, chargerId, action, payload),
        ];
        await sql.query("UPDATE chargers SET last_seen=now() WHERE id=$1", [
          chargerId,
        ]);
        await sql.query(
          "INSERT INTO ocpp_messages(charger_id,message_id,request,response) VALUES ($1,$2,$3,$4)",
          [
            chargerId,
            messageId,
            JSON.stringify(request),
            JSON.stringify(response),
          ],
        );
        return response;
      });
    } catch (error) {
      if (error instanceof ProtocolError)
        return [4, messageId, error.code, error.message, {}];
      console.error(
        "OCPP processing failed",
        error instanceof Error ? error.message : "Unknown error",
      );
      return [4, messageId, "InternalError", "Unable to process request", {}];
    }
  }
  private async dispatch(
    sql: Sql,
    charger: string,
    action: string,
    p: any,
  ): Promise<any> {
    switch (action) {
      case "BootNotification":
        await sql.query(
          "UPDATE chargers SET vendor=$2,model=$3,firmware=$4 WHERE id=$1",
          [
            charger,
            p.chargePointVendor,
            p.chargePointModel,
            p.firmwareVersion ?? null,
          ],
        );
        return {
          status: "Accepted",
          currentTime: new Date().toISOString(),
          interval: 60,
        };
      case "Heartbeat":
        return { currentTime: new Date().toISOString() };
      case "StatusNotification":
        if (
          p.connectorId === 1 ||
          (p.connectorId === 0 && ["Unavailable", "Faulted"].includes(p.status))
        )
          await sql.query("UPDATE chargers SET status=$2 WHERE id=$1", [
            charger,
            p.status,
          ]);
        return {};
      case "Authorize": {
        const valid = (
          await sql.query(
            `SELECT id FROM payments WHERE charger_id=$1 AND id_tag=$2 AND state='authorised' AND expires_at>now()`,
            [charger, p.idTag],
          )
        ).rows.length;
        return { idTagInfo: { status: valid ? "Accepted" : "Invalid" } };
      }
      case "StartTransaction": {
        const payment = (
          await sql.query(
            `SELECT * FROM payments WHERE charger_id=$1 AND id_tag=$2 AND state='authorised' AND expires_at>now()`,
            [charger, p.idTag],
          )
        ).rows[0];
        if (!payment)
          throw new ProtocolError(
            "SecurityError",
            "No valid simulated payment authorisation",
          );
        const existing = (
          await sql.query("SELECT id FROM sessions WHERE payment_id=$1", [
            payment.id,
          ])
        ).rows[0];
        if (existing)
          throw new ProtocolError(
            "OccurrenceConstraintViolation",
            "Authorisation already used; retry with the original message ID",
          );
        const available = (
          await sql.query("SELECT status FROM chargers WHERE id=$1", [charger])
        ).rows[0];
        if (!["Available", "Preparing"].includes(available.status))
          throw new ProtocolError(
            "PropertyConstraintViolation",
            "Connector unavailable",
          );
        const session = (
          await sql.query(
            `INSERT INTO sessions(charger_id,connector_id,payment_id,id_tag,started_at,meter_start,meter_last,last_meter_at,tariff_pence,currency)
          VALUES($1,1,$2,$3,$4,$5,$5,$4,$6,$7) RETURNING id`,
            [
              charger,
              payment.id,
              p.idTag,
              p.timestamp,
              p.meterStart,
              payment.tariff_pence,
              payment.currency,
            ],
          )
        ).rows[0];
        await sql.query("UPDATE chargers SET status='Charging' WHERE id=$1", [
          charger,
        ]);
        return { transactionId: session.id, idTagInfo: { status: "Accepted" } };
      }
      case "MeterValues": {
        const session = await this.session(sql, charger, p.transactionId);
        if (session.stopped_at)
          throw new ProtocolError(
            "PropertyConstraintViolation",
            "Transaction already stopped",
          );
        for (const reading of p.meterValue) {
          // Only total cumulative import energy is billable; exclude per-phase and outlet/inlet variants.
          const samples = reading.sampledValue.filter(
            (s: any) =>
              (!s.measurand ||
                s.measurand === "Energy.Active.Import.Register") &&
              !s.phase &&
              (!s.location || s.location === "Outlet"),
          );
          if (samples.length !== 1)
            throw new ProtocolError(
              "PropertyConstraintViolation",
              "Exactly one cumulative import energy sample is required",
            );
          const energy = energyWh(samples[0]);
          if (
            energy < session.meter_last ||
            new Date(reading.timestamp) < new Date(session.last_meter_at)
          )
            throw new ProtocolError(
              "PropertyConstraintViolation",
              "Meter reading or timestamp moved backwards",
            );
          const existing = (
            await sql.query(
              "SELECT energy_wh FROM meter_readings WHERE session_id=$1 AND timestamp=$2",
              [session.id, reading.timestamp],
            )
          ).rows[0];
          if (existing && existing.energy_wh !== energy)
            throw new ProtocolError(
              "PropertyConstraintViolation",
              "Conflicting reading for timestamp",
            );
          await sql.query(
            "INSERT INTO meter_readings(session_id,timestamp,energy_wh) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
            [session.id, reading.timestamp, energy],
          );
          await sql.query(
            "UPDATE sessions SET meter_last=$2,last_meter_at=$3 WHERE id=$1",
            [session.id, energy, reading.timestamp],
          );
          session.meter_last = energy;
          session.last_meter_at = reading.timestamp;
        }
        return {};
      }
      case "StopTransaction": {
        const session = await this.session(sql, charger, p.transactionId);
        if (p.idTag && p.idTag !== session.id_tag)
          throw new ProtocolError(
            "SecurityError",
            "Token does not own transaction",
          );
        if (session.stopped_at) {
          if (
            session.meter_stop !== p.meterStop ||
            new Date(session.stopped_at).getTime() !==
              new Date(p.timestamp).getTime()
          )
            throw new ProtocolError(
              "PropertyConstraintViolation",
              "Conflicting transaction stop",
            );
          return { idTagInfo: { status: "Accepted" } };
        }
        if (
          p.meterStop < session.meter_last ||
          new Date(p.timestamp) < new Date(session.last_meter_at)
        )
          throw new ProtocolError(
            "PropertyConstraintViolation",
            "Invalid final meter reading or timestamp",
          );
        const cost = costPence(
          p.meterStop - session.meter_start,
          session.tariff_pence,
        );
        if (cost > 2147483647)
          throw new ProtocolError(
            "PropertyConstraintViolation",
            "Session cost exceeds pilot limits",
          );
        await sql.query(
          "UPDATE sessions SET meter_stop=$2,meter_last=$2,stopped_at=$3,cost_pence=$4 WHERE id=$1",
          [session.id, p.meterStop, p.timestamp, cost],
        );
        await sql.query(
          `UPDATE payments SET state=CASE WHEN hold_pence >= $2 THEN 'captured' ELSE 'requires_review' END,captured_pence=CASE WHEN hold_pence >= $2 THEN $2 ELSE NULL END WHERE id=$1`,
          [session.payment_id, cost],
        );
        await sql.query(
          "UPDATE chargers SET status=CASE WHEN status IN ('Charging','SuspendedEV','SuspendedEVSE') THEN 'Finishing' ELSE status END WHERE id=$1",
          [charger],
        );
        return { idTagInfo: { status: "Accepted" } };
      }
    }
  }
  private async session(sql: Sql, charger: string, id: number) {
    const session = (
      await sql.query("SELECT * FROM sessions WHERE id=$1 AND charger_id=$2", [
        id,
        charger,
      ])
    ).rows[0];
    if (!session)
      throw new ProtocolError(
        "PropertyConstraintViolation",
        "Unknown transaction",
      );
    return session;
  }
  async mapSnapshot() {
    // Deliberately separate from the operator snapshot: no customer/session IDs,
    // payment references, tokens or billing details leave this catalogue.
    const points = (
      await this.db.query(`
      SELECT c.id,l.name,l.address,l.latitude,l.longitude,l.connector_type,l.max_power_kw,l.demo_location,
        c.status AS reported_status,c.last_seen,
        COALESCE(c.last_seen>now()-interval '180 seconds',false) AS online,
        CASE WHEN c.last_seen>now()-interval '180 seconds' AND c.telemetry_at>now()-interval '30 seconds'
          THEN c.telemetry->>'powerKw' ELSE NULL END AS power_kw,
        EXISTS(SELECT 1 FROM payments p WHERE p.charger_id=c.id AND p.state='authorised' AND p.expires_at>now()) AS reserved,
        s.started_at AS active_since,s.last_meter_at,
        CASE WHEN s.id IS NOT NULL THEN (s.meter_last-s.meter_start)/1000.0 ELSE NULL END AS energy_kwh
      FROM chargers c JOIN charger_locations l ON l.charger_id=c.id
      LEFT JOIN sessions s ON s.charger_id=c.id AND s.stopped_at IS NULL
      ORDER BY c.id
    `)
    ).rows.map((p) => ({
      id: p.id,
      name: p.name,
      address: p.address,
      latitude: p.latitude,
      longitude: p.longitude,
      connectorId: 1,
      connectorType: p.connector_type,
      maxPowerKw: p.max_power_kw,
      demoLocation: p.demo_location,
      online: p.online,
      lastSeen: p.last_seen,
      status: !p.online
        ? "Offline"
        : ["Faulted", "Unavailable"].includes(p.reported_status)
          ? p.reported_status
          : p.active_since
            ? "Charging"
            : p.reserved &&
                ["Available", "Preparing"].includes(p.reported_status)
              ? "Reserved"
              : p.reported_status,
      reportedStatus: p.reported_status,
      powerKw: p.power_kw === null ? null : Number(p.power_kw),
      activeSession: p.active_since
        ? {
            startedAt: p.active_since,
            energyKwh: Number(p.energy_kwh),
            meterUpdatedAt: p.last_meter_at,
          }
        : null,
    }));
    return {
      mode: "simulation",
      updatedAt: new Date().toISOString(),
      points,
      unmappedCount: Number(
        (
          await this.db.query(`SELECT count(*) AS count FROM chargers c
        WHERE NOT EXISTS(SELECT 1 FROM charger_locations l WHERE l.charger_id=c.id)`)
        ).rows[0].count,
      ),
    };
  }
  async overview() {
    const chargers = (
      await this.db
        .query(`SELECT id,vendor,model,firmware,status,last_seen,telemetry,telemetry_at,
      COALESCE(last_seen>now()-interval '180 seconds',false) AS online FROM chargers ORDER BY id`)
    ).rows;
    const sessions = (
      await this.db.query(
        `SELECT s.id,s.charger_id,s.connector_id,s.started_at,s.stopped_at,s.meter_start,s.meter_last,s.meter_stop,s.tariff_pence,s.currency,s.cost_pence,p.state AS payment_state,p.captured_pence FROM sessions s JOIN payments p ON p.id=s.payment_id ORDER BY s.id DESC LIMIT 100`,
      )
    ).rows;
    const tariffs = (await this.db.query("SELECT * FROM tariffs ORDER BY id"))
      .rows;
    return { mode: "simulation", chargers, sessions, tariffs };
  }
}
