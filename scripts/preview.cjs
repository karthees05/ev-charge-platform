// Embedded local simulation only. Native deployment uses the PostgreSQL adapter.
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const { existsSync } = require("node:fs");
const { createServer } = require("node:net");
const { once } = require("node:events");
const root = resolve(__dirname, "..");
const backend = createRequire(
  resolve(root, "backend/ocpp-gateway/package.json"),
);
const { PGlite } = backend("@electric-sql/pglite");
const { migrate } = backend("./dist/database.js");
const { startServer } = backend("./dist/server.js");
const {
  InteractiveStation,
} = require("../simulators/ocpp-charger/dist/station.js");
process.loadEnvFile(
  resolve(root, existsSync(resolve(root, ".env")) ? ".env" : ".env.example"),
);
async function main() {
  const pg = new PGlite();
  const db = {
    query: (sql, p) => pg.query(sql, p),
    transaction: (fn) =>
      pg.transaction((tx) => fn({ query: (sql, p) => tx.query(sql, p) })),
    close: () => pg.close(),
  };
  const { Aedes } = await import(backend.resolve("aedes"));
  const broker = await Aedes.createBroker();
  const listener = createServer(broker.handle);
  const url = new URL(process.env.MQTT_URL ?? "mqtt://127.0.0.1:1883");
  if (!["127.0.0.1", "localhost"].includes(url.hostname))
    throw new Error("Embedded preview broker must use localhost.");
  listener.listen(Number(url.port || 1883), "127.0.0.1");
  await once(listener, "listening");
  const chargerId = process.env.CHARGER_ID ?? "EVSE-001";
  await migrate(db, chargerId);
  const app = await startServer(db, {
    apiKey: process.env.API_KEY,
    devicePassword: process.env.DEVICE_PASSWORD,
    chargerId,
    mqttUrl: url.href,
    host: "127.0.0.1",
    port: Number(process.env.PORT ?? 3001),
  });
  const station = await new InteractiveStation({
    url: `ws://127.0.0.1:${app.port}/ocpp/${chargerId}`,
    chargerId,
    password: process.env.DEVICE_PASSWORD,
    mqttUrl: url.href,
  }).start();
  console.log(
    "Embedded simulation ready. Run npm run dev:web and open http://localhost:3000/kiosk. Database resets when this process stops.",
  );
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await station.close();
    await app.close();
    await new Promise((resolve) => broker.close(resolve));
    await new Promise((resolve) => listener.close(resolve));
    await db.close();
  };
  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());
}
main().catch((error) => {
  console.error(error);
  process.exit(1);
});
