import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Aedes } from "aedes";
import { WebSocket } from "ws";
import { Database, migrate, Sql } from "../src/database";
import { Platform } from "../src/platform";
import { costPence } from "../src/protocol";
import { startServer } from "../src/server";

const pg = new PGlite();
const sql: Sql = { query: async (text, params) => pg.query(text, params) };
const db: Database = {
  ...sql,
  transaction: (fn) =>
    pg.transaction((tx) =>
      fn({ query: async (text, params) => tx.query(text, params) }),
    ),
  close: () => pg.close(),
};
const platform = new Platform(db);
let broker: Aedes;
let mqttServer: ReturnType<typeof createServer>;
let server: Awaited<ReturnType<typeof startServer>>;
let base: string;
let mqttUrl: string;
const now = () => new Date().toISOString();
const call = (action: string, payload: unknown, id: string = randomUUID()) =>
  platform.call("EVSE-001", id, action, payload);
async function accepted(action: string, payload: unknown, id?: string) {
  const frame = await call(action, payload, id);
  assert.equal(frame[0], 3, JSON.stringify(frame));
  return frame[2] as any;
}
async function reset() {
  await db.query(
    "TRUNCATE kiosk_commands,kiosk_visits,ocpp_messages,meter_readings,sessions,payments RESTART IDENTITY",
  );
  await accepted("BootNotification", {
    chargePointVendor: "Test",
    chargePointModel: "AC-22",
  });
  await accepted("StatusNotification", {
    connectorId: 1,
    status: "Available",
    errorCode: "NoError",
  });
}
async function start(hold = 2000) {
  const payment = await platform.authorise("EVSE-001", randomUUID(), hold);
  const payload = {
    connectorId: 1,
    idTag: payment.id_tag,
    meterStart: 100000,
    timestamp: now(),
  };
  const response = await accepted("StartTransaction", payload);
  return { payment, payload, id: response.transactionId };
}
before(async () => {
  await pg.exec((await import("../src/database")).schema);
  await db.query("INSERT INTO chargers(id) VALUES ($1)", ["EVSE-001"]);
  const { Aedes } = await import("aedes");
  broker = await Aedes.createBroker();
  mqttServer = createServer(broker.handle);
  mqttServer.listen(0, "127.0.0.1");
  await once(mqttServer, "listening");
  mqttUrl = `mqtt://127.0.0.1:${(mqttServer.address() as any).port}`;
  server = await startServer(db, {
    apiKey: "operator-secret",
    devicePassword: "device-secret",
    chargerId: "EVSE-001",
    host: "127.0.0.1",
    port: 0,
    mqttUrl,
  });
  base = `http://127.0.0.1:${server.port}`;
});
after(async () => {
  await server?.close();
  await new Promise<void>((resolve) => broker.close(() => resolve()));
  await new Promise<void>((resolve) => mqttServer.close(() => resolve()));
  await db.close();
});

test("integer billing rounds half pence up without floating-point money", () => {
  assert.equal(costPence(1500, 45), 68);
  assert.equal(costPence(12500, 45), 563);
  assert.equal(costPence(0, 45), 0);
});
test("migrations can be applied repeatedly", async () => {
  await migrate(db, "EVSE-001");
});
test("health and operator API enforce access", async () => {
  assert.equal((await fetch(`${base}/health`)).status, 200);
  assert.equal((await fetch(`${base}/api/overview`)).status, 401);
  assert.equal(
    (
      await fetch(`${base}/api/overview`, {
        headers: { "X-API-Key": "operator-secret" },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await fetch(`${base}/api/demo/authorisations`, {
        method: "POST",
        headers: {
          "X-API-Key": "operator-secret",
          "Content-Type": "application/json",
        },
        body: "{}",
      })
    ).status,
    400,
  );
});
test("unsupported and malformed OCPP requests return CALLERROR", async () => {
  await reset();
  assert.equal((await call("Reset", {}))[2], "NotImplemented");
  assert.equal(
    (await call("StartTransaction", { connectorId: 0 }))[2],
    "FormationViolation",
  );
  assert.equal((await call("toString", {}))[2], "NotImplemented");
});
test("unknown tokens cannot start charging", async () => {
  await reset();
  assert.equal(
    (await accepted("Authorize", { idTag: "unknown" })).idTagInfo.status,
    "Invalid",
  );
  assert.equal(
    (
      await call("StartTransaction", {
        connectorId: 1,
        idTag: "unknown",
        meterStart: 0,
        timestamp: now(),
      })
    )[2],
    "SecurityError",
  );
});
test("authorisation retry is idempotent; a second reservation is rejected", async () => {
  await reset();
  const key = randomUUID();
  const first = await platform.authorise("EVSE-001", key, 2000);
  const retry = await platform.authorise("EVSE-001", key, 2000);
  assert.equal(first.id, retry.id);
  await assert.rejects(() => platform.authorise("EVSE-001", key, 3000));
  await assert.rejects(() =>
    platform.authorise("EVSE-001", randomUUID(), 2000),
  );
});
test("duplicate starts replay across service instances and do not create two sessions", async () => {
  await reset();
  const payment = await platform.authorise("EVSE-001", randomUUID(), 2000);
  const id = randomUUID();
  const p = {
    connectorId: 1,
    idTag: payment.id_tag,
    meterStart: 0,
    timestamp: now(),
  };
  const one = await call("StartTransaction", p, id);
  const two = await new Platform(db).call(
    "EVSE-001",
    id,
    "StartTransaction",
    p,
  );
  assert.deepEqual(one, two);
  assert.equal((await db.query("SELECT * FROM sessions")).rows.length, 1);
  assert.equal(
    (await call("StartTransaction", { ...p, meterStart: 1 }, id))[2],
    "ProtocolError",
  );
  assert.equal(
    (await call("StartTransaction", p))[2],
    "OccurrenceConstraintViolation",
  );
});
test("session snapshots tariff; stop replay cannot capture twice", async () => {
  await reset();
  const { id } = await start();
  await db.query("UPDATE tariffs SET pence_per_kwh=90 WHERE id='pilot-ac'");
  const payload = { transactionId: id, meterStop: 101500, timestamp: now() };
  await accepted("StopTransaction", payload);
  await accepted("StopTransaction", payload);
  const session = (await db.query("SELECT * FROM sessions WHERE id=$1", [id]))
    .rows[0];
  const payment = (
    await db.query("SELECT * FROM payments WHERE id=$1", [session.payment_id])
  ).rows[0];
  assert.equal(session.tariff_pence, 45);
  assert.equal(session.cost_pence, 68);
  assert.equal(payment.captured_pence, 68);
  assert.equal(payment.state, "captured");
  assert.equal(
    (await call("StopTransaction", { ...payload, meterStop: 102000 }))[2],
    "PropertyConstraintViolation",
  );
  await db.query("UPDATE tariffs SET pence_per_kwh=45 WHERE id='pilot-ac'");
});
test("meter decreases, phase-only readings, unsupported units and stale timestamps cannot affect billing", async () => {
  await reset();
  const { id } = await start();
  const reading = (value: string, extra = {}) => ({
    connectorId: 1,
    transactionId: id,
    meterValue: [
      { timestamp: now(), sampledValue: [{ value, unit: "Wh", ...extra }] },
    ],
  });
  await accepted("MeterValues", reading("101", { unit: "kWh" }));
  assert.equal(
    (await call("MeterValues", reading("100900")))[2],
    "PropertyConstraintViolation",
  );
  assert.equal(
    (await call("MeterValues", reading("102000", { phase: "L1" })))[2],
    "PropertyConstraintViolation",
  );
  assert.equal(
    (await call("MeterValues", reading("102000", { unit: "W" })))[2],
    "PropertyConstraintViolation",
  );
  assert.equal(
    (
      await call("StopTransaction", {
        transactionId: id,
        meterStop: 100500,
        timestamp: now(),
      })
    )[2],
    "PropertyConstraintViolation",
  );
  const stale = reading("102000");
  stale.meterValue[0].timestamp = "2020-01-01T00:00:00Z";
  assert.equal(
    (await call("MeterValues", stale))[2],
    "PropertyConstraintViolation",
  );
  assert.equal(
    (await db.query("SELECT meter_last FROM sessions WHERE id=$1", [id]))
      .rows[0].meter_last,
    101000,
  );
});
test("a failing meter batch rolls back earlier readings", async () => {
  await reset();
  const { id } = await start();
  const time = now();
  const result = await call("MeterValues", {
    connectorId: 1,
    transactionId: id,
    meterValue: [
      { timestamp: time, sampledValue: [{ value: "101000" }] },
      { timestamp: time, sampledValue: [{ value: "99000" }] },
    ],
  });
  assert.equal(result[0], 4);
  assert.equal((await db.query("SELECT * FROM meter_readings")).rows.length, 0);
  assert.equal(
    (await db.query("SELECT meter_last FROM sessions")).rows[0].meter_last,
    100000,
  );
});
test("cost exceeding the simulated hold is flagged rather than falsely captured", async () => {
  await reset();
  const { id } = await start(10);
  await accepted("StopTransaction", {
    transactionId: id,
    meterStop: 101500,
    timestamp: now(),
  });
  const p = (await db.query("SELECT * FROM payments")).rows[0];
  assert.equal(p.state, "requires_review");
  assert.equal(p.captured_pence, null);
});
test("faults and expired authorisations prevent starts", async () => {
  await reset();
  const payment = await platform.authorise("EVSE-001", randomUUID(), 2000);
  await accepted("StatusNotification", {
    connectorId: 1,
    status: "Faulted",
    errorCode: "GroundFailure",
  });
  assert.equal(
    (
      await call("StartTransaction", {
        connectorId: 1,
        idTag: payment.id_tag,
        meterStart: 0,
        timestamp: now(),
      })
    )[2],
    "PropertyConstraintViolation",
  );
  await db.query("UPDATE payments SET expires_at=now()-interval '1 minute'");
  assert.equal(
    (await accepted("Authorize", { idTag: payment.id_tag })).idTagInfo.status,
    "Invalid",
  );
});
test("WebSocket authentication and subprotocol are required", async () => {
  for (const [protocol, authorization] of [
    ["ocpp1.6", "Basic invalid"],
    [
      "ocpp2.0.1",
      `Basic ${Buffer.from("EVSE-001:device-secret").toString("base64")}`,
    ],
  ]) {
    const ws = new WebSocket(
      `${base.replace("http", "ws")}/ocpp/EVSE-001`,
      protocol,
      { headers: { authorization } },
    );
    await new Promise<void>((resolve) => {
      ws.once("unexpected-response", (_req, res) => {
        assert.equal(res.statusCode, 401);
        res.resume();
        ws.terminate();
        resolve();
      });
      ws.on("error", () => {});
    });
  }
});
test("complete simulator exercises OCPP, MQTT, REST and simulated settlement", async () => {
  await reset();
  const child = spawn(
    process.execPath,
    ["--import", "tsx", resolve("../../simulators/ocpp-charger/src/main.ts")],
    {
      env: {
        ...process.env,
        API_KEY: "operator-secret",
        DEVICE_PASSWORD: "device-secret",
        CHARGER_ID: "EVSE-001",
        BACKEND_URL: base,
        OCPP_URL: `${base.replace("http", "ws")}/ocpp/EVSE-001`,
        MQTT_URL: mqttUrl,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const timer = setTimeout(() => child.kill(), 20000);
  const [code] = await once(child, "exit");
  clearTimeout(timer);
  assert.equal(code, 0, output);
  const overview = await server.platform.overview();
  assert.equal(overview.sessions.length, 1);
  assert.equal(overview.sessions[0].cost_pence, 68);
  assert.equal(overview.sessions[0].payment_state, "captured");
  // MQTT delivery is asynchronous relative to the OCPP response.
  for (let i = 0; i < 30; i++) {
    const charger = (await db.query("SELECT * FROM chargers")).rows[0];
    if (
      charger.telemetry?.sessionEnergyKwh === 1.5 &&
      charger.telemetry.powerKw === 0
    ) {
      assert.equal(charger.telemetry.powerKw, 0);
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail("MQTT telemetry not persisted");
});
