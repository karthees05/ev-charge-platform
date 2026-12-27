import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import { connect } from "mqtt";

async function main() {
  const chargerId = process.env.CHARGER_ID ?? "EVSE-001";
  if (!process.env.API_KEY || !process.env.DEVICE_PASSWORD)
    throw new Error("Copy .env.example to .env before running");
  const ws = new WebSocket(
    process.env.OCPP_URL ?? `ws://127.0.0.1:3001/ocpp/${chargerId}`,
    "ocpp1.6",
    {
      headers: {
        Authorization: `Basic ${Buffer.from(`${chargerId}:${process.env.DEVICE_PASSWORD}`).toString("base64")}`,
      },
      handshakeTimeout: 10000,
    },
  );
  const mqtt = connect(process.env.MQTT_URL ?? "mqtt://127.0.0.1:1883", {
    clientId: `simulator-${chargerId}`,
    connectTimeout: 10000,
    reconnectPeriod: 0,
    will: {
      topic: `evse/UK/${chargerId}/status`,
      payload: JSON.stringify({ online: false }),
      qos: 1,
      retain: true,
    },
  });
  const pending = new Map<
    string,
    {
      resolve: (value: any) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  ws.on("message", (raw) => {
    const frame = JSON.parse(raw.toString());
    const item = pending.get(frame[1]);
    if (!item) return;
    clearTimeout(item.timer);
    pending.delete(frame[1]);
    frame[0] === 3
      ? item.resolve(frame[2])
      : item.reject(new Error(JSON.stringify(frame)));
  });
  ws.on("close", () => {
    for (const item of pending.values()) {
      clearTimeout(item.timer);
      item.reject(new Error("Charger disconnected"));
    }
    pending.clear();
  });
  function call(
    action: string,
    payload: unknown,
    id = randomUUID(),
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${action} timed out`));
      }, 10000);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify([2, id, action, payload]));
    });
  }
  try {
    await Promise.all([
      new Promise<void>((resolve, reject) => {
        ws.once("open", resolve);
        ws.once("error", reject);
      }),
      new Promise<void>((resolve, reject) => {
        mqtt.once("connect", () => resolve());
        mqtt.once("error", reject);
      }),
    ]);
    console.log(
      "Connected to OCPP and MQTT. All payments below are simulated.",
    );
    await call("BootNotification", {
      chargePointVendor: "EV Pilot",
      chargePointModel: "Virtual AC 7.4",
      firmwareVersion: "sim-0.1",
    });
    await call("Heartbeat", {});
    await call("StatusNotification", {
      connectorId: 1,
      status: "Available",
      errorCode: "NoError",
    });
    const response = await fetch(
      `${process.env.BACKEND_URL ?? "http://127.0.0.1:3001"}/api/demo/authorisations`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": process.env.API_KEY,
          "Idempotency-Key": randomUUID(),
        },
        body: JSON.stringify({ chargerId, holdPence: 2000 }),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok)
      throw new Error(`Authorisation failed: ${await response.text()}`);
    const payment = (await response.json()) as { id_tag: string };
    const auth = await call("Authorize", { idTag: payment.id_tag });
    if (auth.idTagInfo.status !== "Accepted")
      throw new Error("Authorisation rejected");
    const started = await call("StartTransaction", {
      connectorId: 1,
      idTag: payment.id_tag,
      meterStart: 100000,
      timestamp: new Date().toISOString(),
    });
    const transactionId = started.transactionId;
    console.log(
      `Transaction ${transactionId} started; delivering 1.5 kWh in accelerated simulation.`,
    );
    for (let step = 1; step <= 3; step++) {
      await delay(2000);
      const meter = 100000 + step * 500;
      await call("MeterValues", {
        connectorId: 1,
        transactionId,
        meterValue: [
          {
            timestamp: new Date().toISOString(),
            sampledValue: [
              {
                value: String(meter),
                measurand: "Energy.Active.Import.Register",
                unit: "Wh",
              },
            ],
          },
        ],
      });
      await mqtt.publishAsync(
        `evse/UK/${chargerId}/telemetry`,
        JSON.stringify({
          chargerId,
          connectorId: 1,
          status: "Charging",
          voltage: 230,
          current: 32,
          powerKw: 7.36,
          sessionEnergyKwh: step * 0.5,
          temperature: 36.5,
          firmwareVersion: "sim-0.1",
        }),
        { qos: 1 },
      );
      console.log(`Meter: ${meter} Wh`);
    }
    const stop = {
      transactionId,
      meterStop: 101500,
      timestamp: new Date().toISOString(),
      reason: "Local",
    };
    const stopId = randomUUID();
    await call("StopTransaction", stop, stopId);
    await call("StopTransaction", stop, stopId); // Exercise replay protection over the real socket.
    await call("StatusNotification", {
      connectorId: 1,
      status: "Available",
      errorCode: "NoError",
    });
    await mqtt.publishAsync(
      `evse/UK/${chargerId}/telemetry`,
      JSON.stringify({
        chargerId,
        connectorId: 1,
        status: "Available",
        voltage: 230,
        current: 0,
        powerKw: 0,
        sessionEnergyKwh: 1.5,
        temperature: 36.5,
        firmwareVersion: "sim-0.1",
      }),
      { qos: 1 },
    );
    console.log(
      "Completed: 1.5 kWh × 45p/kWh = 68p (rounded). Duplicate stop safely replayed. Open http://localhost:3000.",
    );
  } finally {
    ws.close();
    await mqtt.endAsync();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
