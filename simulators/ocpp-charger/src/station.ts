import { randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import { connect, MqttClient } from "mqtt";
export class InteractiveStation {
  ws: WebSocket;
  mqtt?: MqttClient;
  meter = 100000;
  sessionStartMeter = 100000;
  transaction: number | null = null;
  tag = "";
  busy = false;
  rejectStart = false;
  rejectStop = false;
  ignoreCommands = false;
  commandsReceived = 0;
  private pending = new Map<
    string,
    {
      resolve: (v: any) => void;
      reject: (e: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private timers: ReturnType<typeof setInterval>[] = [];
  private ticking = false;
  private closing = false;
  constructor(
    private config: {
      url: string;
      chargerId: string;
      password: string;
      mqttUrl?: string;
      tickMs?: number;
    },
  ) {
    this.ws = new WebSocket(config.url, "ocpp1.6", {
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.chargerId}:${config.password}`).toString("base64")}`,
      },
      handshakeTimeout: 5000,
    });
    this.ws.on("error", () => {});
    this.ws.on("message", (raw) => {
      const frame = JSON.parse(raw.toString());
      if (frame[0] === 2) {
        void this.remote(frame).catch((error) =>
          console.error("Virtual station:", error.message),
        );
        return;
      }
      const item = this.pending.get(frame[1]);
      if (!item) return;
      clearTimeout(item.timer);
      this.pending.delete(frame[1]);
      frame[0] === 3
        ? item.resolve(frame[2])
        : item.reject(new Error(JSON.stringify(frame)));
    });
    this.ws.on("close", () => {
      this.timers.forEach(clearInterval);
      for (const item of this.pending.values()) {
        clearTimeout(item.timer);
        item.reject(new Error("Station disconnected"));
      }
      this.pending.clear();
    });
  }
  async start() {
    await new Promise<void>((resolve, reject) => {
      this.ws.once("open", resolve);
      this.ws.once("error", reject);
    });
    if (this.config.mqttUrl) {
      this.mqtt = connect(this.config.mqttUrl, { reconnectPeriod: 0 });
      await new Promise<void>((resolve, reject) => {
        this.mqtt!.once("connect", () => resolve());
        this.mqtt!.once("error", reject);
      });
    }
    await this.call("BootNotification", {
      chargePointVendor: "EV Pilot",
      chargePointModel: "Interactive AC",
      firmwareVersion: "kiosk-sim-1",
    });
    await this.status("Available");
    this.timers.push(
      setInterval(() => {
        if (!this.closing) void this.call("Heartbeat", {}).catch(() => {});
      }, 10000),
    );
    this.timers.push(
      setInterval(() => void this.tick(), this.config.tickMs ?? 2000),
    );
    return this;
  }
  async call(action: string, payload: unknown) {
    return new Promise<any>((resolve, reject) => {
      const id = randomUUID();
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${action} timed out`));
      }, 6000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify([2, id, action, payload]));
    });
  }
  private status(status: string) {
    return this.call("StatusNotification", {
      connectorId: 1,
      status,
      errorCode: "NoError",
    });
  }
  private async remote(frame: any) {
    const [_, id, action, payload] = frame;
    this.commandsReceived++;
    if (this.ignoreCommands) return;
    if (action === "RemoteStartTransaction") {
      if (
        this.rejectStart ||
        this.transaction !== null ||
        this.busy ||
        payload.connectorId !== 1
      ) {
        this.ws.send(JSON.stringify([3, id, { status: "Rejected" }]));
        return;
      }
      this.busy = true;
      this.ws.send(JSON.stringify([3, id, { status: "Accepted" }]));
      try {
        const auth = await this.call("Authorize", { idTag: payload.idTag });
        if (auth.idTagInfo.status !== "Accepted") return;
        this.tag = payload.idTag;
        this.sessionStartMeter = this.meter;
        const result = await this.call("StartTransaction", {
          connectorId: 1,
          idTag: this.tag,
          meterStart: this.meter,
          timestamp: new Date().toISOString(),
        });
        this.transaction = result.transactionId;
        await this.publish();
      } finally {
        this.busy = false;
      }
    } else if (action === "RemoteStopTransaction") {
      if (
        this.rejectStop ||
        this.busy ||
        this.transaction === null ||
        payload.transactionId !== this.transaction
      ) {
        this.ws.send(JSON.stringify([3, id, { status: "Rejected" }]));
        return;
      }
      this.busy = true;
      this.ws.send(JSON.stringify([3, id, { status: "Accepted" }]));
      try {
        while (this.ticking)
          await new Promise((resolve) => setTimeout(resolve, 10));
        await this.call("StopTransaction", {
          transactionId: this.transaction,
          idTag: this.tag,
          meterStop: this.meter,
          timestamp: new Date().toISOString(),
          reason: "Remote",
        });
        this.transaction = null;
        await this.status("Available");
        await this.publish();
      } finally {
        this.busy = false;
      }
    } else
      this.ws.send(
        JSON.stringify([
          4,
          id,
          "NotImplemented",
          "Unsupported virtual station command",
          {},
        ]),
      );
  }
  private async tick() {
    if (this.transaction === null || this.ticking || this.busy || this.closing)
      return;
    this.ticking = true;
    try {
      this.meter += 100;
      await this.call("MeterValues", {
        connectorId: 1,
        transactionId: this.transaction,
        meterValue: [
          {
            timestamp: new Date().toISOString(),
            sampledValue: [
              {
                value: String(this.meter),
                unit: "Wh",
                measurand: "Energy.Active.Import.Register",
              },
            ],
          },
        ],
      });
      await this.publish();
    } catch (error) {
      if (!this.closing)
        console.error(
          "Virtual meter:",
          error instanceof Error ? error.message : "Failed",
        );
    } finally {
      this.ticking = false;
    }
  }
  private async publish() {
    if (this.mqtt)
      await this.mqtt.publishAsync(
        `evse/UK/${this.config.chargerId}/telemetry`,
        JSON.stringify({
          chargerId: this.config.chargerId,
          connectorId: 1,
          status: this.transaction === null ? "Available" : "Charging",
          voltage: 230,
          current: this.transaction === null ? 0 : 32,
          powerKw: this.transaction === null ? 0 : 7.36,
          sessionEnergyKwh: (this.meter - this.sessionStartMeter) / 1000,
          temperature: 36.5,
          firmwareVersion: "kiosk-sim-1",
        }),
        { qos: 1 },
      );
  }
  async close() {
    this.closing = true;
    this.timers.forEach(clearInterval);
    this.ws.terminate();
    await this.mqtt?.endAsync();
  }
}
