const { existsSync } = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
const { createServer } = require("node:net");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const { resolve } = require("node:path");
const { chromium } = require("@playwright/test");
const { connect } = require("mqtt");
const { migrate } = require("../../backend/ocpp-gateway/dist/database.js");
const { startServer } = require("../../backend/ocpp-gateway/dist/server.js");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, message, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(50);
  }
  throw new Error(message);
}
class Environment {
  async start() {
    this.pg = new PGlite();
    this.telemetryWrites = 0;
    const query = async (executor, sql, params) => {
      if (this.failure && sql.includes(this.failure)) {
        this.failure = null;
        throw new Error("E2E injected database failure");
      }
      if (sql.includes("UPDATE chargers SET telemetry="))
        this.telemetryWrites++;
      return executor.query(sql, params);
    };
    this.db = {
      query: (sql, params) => query(this.pg, sql, params),
      transaction: (fn) =>
        this.pg.transaction((tx) =>
          fn({ query: (sql, params) => query(tx, sql, params) }),
        ),
      close: () => this.pg.close(),
    };
    await migrate(this.db, "EVSE-001");
    const { Aedes } = await import("aedes");
    this.broker = await Aedes.createBroker();
    this.mqttServer = createServer(this.broker.handle);
    this.mqttServer.listen(0, "127.0.0.1");
    await once(this.mqttServer, "listening");
    this.mqttUrl = `mqtt://127.0.0.1:${this.mqttServer.address().port}`;
    this.publisher = connect(this.mqttUrl, { reconnectPeriod: 0 });
    await once(this.publisher, "connect");
    this.config = {
      apiKey: "e2e-operator-key",
      devicePassword: "e2e-device-key",
      chargerId: "EVSE-001",
      host: "127.0.0.1",
      port: 0,
      mqttUrl: this.mqttUrl,
    };
    await this.startBackend();
  }
  async startBackend() {
    if (this.backend) return;
    this.backend = await startServer(this.db, this.config);
    this.config.port = this.backend.port;
    this.base = `http://127.0.0.1:${this.backend.port}`;
    // Subscription is a real broker-side readiness condition, not a fixed sleep.
    await until(
      () =>
        Object.values(this.broker.clients).some(
          (c) =>
            c.id === "csms-EVSE-001" &&
            c.subscriptions?.["evse/UK/EVSE-001/telemetry"],
        ),
      "Backend MQTT subscription was not ready",
    );
  }
  async stopBackend() {
    if (this.backend) {
      await this.backend.close();
      this.backend = null;
    }
  }
  async reset() {
    this.failure = null;
    await this.startBackend();
    await this.db.query(
      "TRUNCATE kiosk_commands,kiosk_visits,ocpp_messages,meter_readings,sessions,payments RESTART IDENTITY",
    );
    await this.db.query(
      "UPDATE chargers SET status='Unavailable',last_seen=NULL,vendor=NULL,model=NULL,firmware=NULL,telemetry=NULL,telemetry_at=NULL",
    );
    await this.db.query(
      "UPDATE tariffs SET pence_per_kwh=45 WHERE id='pilot-ac'",
    );
    this.telemetryWrites = 0;
  }
  async ensureWeb(parameters) {
    if (!this.web) {
      const probe = createServer();
      probe.listen(0, "127.0.0.1");
      await once(probe, "listening");
      const port = probe.address().port;
      await new Promise((resolve) => probe.close(resolve));
      this.webUrl = `http://127.0.0.1:${port}`;
      this.webLog = "";
      this.web = spawn(
        process.execPath,
        [
          require.resolve("next/dist/bin/next"),
          "start",
          "--hostname",
          "127.0.0.1",
          "--port",
          String(port),
        ],
        {
          cwd: resolve(__dirname, "../.runtime/admin"),
          env: {
            ...process.env,
            API_KEY: this.config.apiKey,
            BACKEND_URL: this.base,
            NEXT_TELEMETRY_DISABLED: "1",
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      this.web.stdout.on("data", (chunk) => (this.webLog += chunk));
      this.web.stderr.on("data", (chunk) => (this.webLog += chunk));
      await until(
        async () => {
          if (this.web.exitCode !== null) throw new Error(this.webLog);
          try {
            return (
              await fetch(this.webUrl, { signal: AbortSignal.timeout(1000) })
            ).ok;
          } catch {
            return false;
          }
        },
        "E2E Next.js server did not start. Build with npm run test:e2e first.",
        30000,
      );
    }
    if (!this.browser) {
      const channel =
        process.env.E2E_BROWSER_CHANNEL ||
        (process.platform === "darwin" &&
        existsSync(
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        )
          ? "chrome"
          : undefined);
      this.browser = await chromium.launch({
        channel,
        headless: !parameters.headed,
        slowMo: parameters.slowMo ?? 0,
      });
    }
  }
  async publish(payload, topic = "evse/UK/EVSE-001/telemetry") {
    await this.publisher.publishAsync(
      topic,
      typeof payload === "string" ? payload : JSON.stringify(payload),
      { qos: 1 },
    );
  }
  async stop() {
    await this.browser?.close();
    if (this.web && this.web.exitCode === null) {
      const exit = once(this.web, "exit");
      this.web.kill("SIGTERM");
      const timer = setTimeout(() => this.web.kill("SIGKILL"), 5000);
      await exit;
      clearTimeout(timer);
    }
    await this.publisher?.endAsync();
    await this.stopBackend();
    if (this.broker) await new Promise((resolve) => this.broker.close(resolve));
    if (this.mqttServer?.listening)
      await new Promise((resolve) => this.mqttServer.close(resolve));
    await this.db?.close();
  }
}
module.exports = { environment: new Environment(), until, delay };
