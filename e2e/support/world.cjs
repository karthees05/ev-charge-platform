const { World, setWorldConstructor } = require("@cucumber/cucumber");
const { WebSocket } = require("ws");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const { environment, until } = require("./environment.cjs");

class ChargingWorld extends World {
  constructor(options) {
    super(options);
    this.env = environment;
    this.sockets = new Set();
    this.messages = [];
    this.clock = Date.now() - 60000;
  }
  timestamp() {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }
  async connect(options = {}) {
    const ws = new WebSocket(
      `${this.env.base.replace("http", "ws")}/ocpp/${options.chargerId ?? "EVSE-001"}`,
      options.protocol ?? "ocpp1.6",
      {
        headers: options.noCredentials
          ? {}
          : {
              Authorization: `Basic ${Buffer.from(`EVSE-001:${options.password ?? this.env.config.devicePassword}`).toString("base64")}`,
            },
        handshakeTimeout: 5000,
      },
    );
    this.sockets.add(ws);
    ws.on("error", () => {});
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("WebSocket handshake timed out")),
        6000,
      );
      ws.once("open", () => {
        clearTimeout(timer);
        resolve({ ws, status: 101 });
      });
      ws.once("unexpected-response", (_req, res) => {
        clearTimeout(timer);
        const status = res.statusCode;
        res.resume();
        ws.terminate();
        resolve({ ws, status });
      });
      ws.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    this.handshake = result.status;
    if (result.status === 101) {
      ws.pending = new Map();
      ws.on("message", (raw) => {
        const frame = JSON.parse(raw.toString());
        this.messages.push({ direction: "CSMS → charger", frame });
        const waiting = ws.pending.get(frame[1]);
        if (waiting) {
          clearTimeout(waiting.timer);
          ws.pending.delete(frame[1]);
          waiting.resolve(frame);
        }
      });
      ws.on("close", () => {
        for (const item of ws.pending.values()) {
          clearTimeout(item.timer);
          item.reject(new Error("Socket closed before OCPP response"));
        }
        ws.pending.clear();
      });
      this.ws = ws;
    }
    return result;
  }
  async disconnect() {
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) return;
    const ws = this.ws;
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        ws.terminate();
        resolve();
      }, 1000);
      ws.once("close", () => {
        clearTimeout(timer);
        resolve();
      });
      ws.close();
    });
    await until(
      () => ws.readyState === WebSocket.CLOSED,
      "Charger did not disconnect",
    );
  }
  async call(action, payload, id = randomUUID()) {
    const request = [2, id, action, payload];
    this.lastCall = { action, payload, id };
    this.messages.push({ direction: "charger → CSMS", frame: request });
    this.frame = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.ws.pending.delete(id);
        reject(new Error(`OCPP ${action} timed out`));
      }, 6000);
      this.ws.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify(request));
    });
    return this.frame;
  }
  async accepted(action, payload, id) {
    const frame = await this.call(action, payload, id);
    assert.equal(frame[0], 3, JSON.stringify(frame));
    return frame[2];
  }
  async available(status = "Available") {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) await this.connect();
    await this.accepted("BootNotification", {
      chargePointVendor: "E2E",
      chargePointModel: "Virtual AC",
      firmwareVersion: "e2e-1",
    });
    await this.status(status);
  }
  async status(status, connectorId = 1) {
    return this.accepted("StatusNotification", {
      connectorId,
      status,
      errorCode: status === "Faulted" ? "GroundFailure" : "NoError",
    });
  }
  async authorise(
    body = { chargerId: "EVSE-001", holdPence: 2000 },
    options = {},
  ) {
    const headers = { "Content-Type": "application/json" };
    if (options.key !== "missing")
      headers["X-API-Key"] =
        options.key === "invalid" ? "wrong-key" : this.env.config.apiKey;
    if (options.idempotency !== null)
      headers["Idempotency-Key"] = options.idempotency ?? randomUUID();
    const response = await fetch(`${this.env.base}/api/demo/authorisations`, {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    this.httpStatus = response.status;
    this.httpBody = await response.json();
    if (response.ok) this.payment = this.httpBody;
    return { status: this.httpStatus, body: this.httpBody };
  }
  startPayload() {
    return {
      connectorId: 1,
      idTag: this.payment?.id_tag ?? "unknown",
      meterStart: 100000,
      timestamp: this.timestamp(),
    };
  }
  async start(hold = 2000) {
    if (!this.payment) {
      const response = await this.authorise({
        chargerId: "EVSE-001",
        holdPence: hold,
      });
      assert.equal(response.status, 201, JSON.stringify(response.body));
    }
    this.startRequest = {
      action: "StartTransaction",
      payload: this.startPayload(),
      id: randomUUID(),
    };
    const result = await this.accepted(
      this.startRequest.action,
      this.startRequest.payload,
      this.startRequest.id,
    );
    this.transactionId = result.transactionId;
  }
  meterPayload(value, unit = "Wh", extra = {}) {
    return {
      connectorId: 1,
      transactionId: this.transactionId,
      meterValue: [
        {
          timestamp: this.timestamp(),
          sampledValue: [{ value: String(value), unit, ...extra }],
        },
      ],
    };
  }
  stopPayload(energy = 1500) {
    return {
      transactionId: this.transactionId,
      meterStop: 100000 + energy,
      timestamp: this.timestamp(),
    };
  }
  async stop(energy = 1500) {
    this.stopRequest = {
      action: "StopTransaction",
      payload: this.stopPayload(energy),
      id: randomUUID(),
    };
    await this.accepted(
      this.stopRequest.action,
      this.stopRequest.payload,
      this.stopRequest.id,
    );
  }
  async overview() {
    const response = await fetch(`${this.env.base}/api/overview`, {
      headers: { "X-API-Key": this.env.config.apiKey },
      signal: AbortSignal.timeout(8000),
    });
    assert.equal(response.status, 200);
    return response.json();
  }
  telemetry(overrides = {}) {
    return {
      chargerId: "EVSE-001",
      connectorId: 1,
      status: "Charging",
      voltage: 230,
      current: 32,
      powerKw: 7.36,
      sessionEnergyKwh: 1.5,
      temperature: 36.5,
      firmwareVersion: "e2e-1",
      ...overrides,
    };
  }
  async close() {
    for (const ws of this.sockets)
      if (ws.readyState !== WebSocket.CLOSED) ws.terminate();
  }
}
setWorldConstructor(ChargingWorld);
