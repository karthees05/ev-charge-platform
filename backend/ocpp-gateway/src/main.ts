import { migrate, postgres } from "./database";
import { startServer } from "./server";
async function main() {
  for (const key of ["DATABASE_URL", "API_KEY", "DEVICE_PASSWORD"])
    if (!process.env[key])
      throw new Error(`${key} is required. Copy .env.example to .env.`);
  const chargerId = process.env.CHARGER_ID ?? "EVSE-001";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(chargerId))
    throw new Error("Invalid CHARGER_ID");
  const db = postgres(process.env.DATABASE_URL!);
  try {
    await migrate(db, chargerId);
    const server = await startServer(db, {
      apiKey: process.env.API_KEY!,
      devicePassword: process.env.DEVICE_PASSWORD!,
      chargerId,
      mqttUrl: process.env.MQTT_URL,
      host: process.env.HOST ?? "127.0.0.1",
      port: Number(process.env.PORT ?? 3001),
    });
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      await server.close();
      await db.close();
    };
    process.once("SIGINT", () => {
      void stop();
    });
    process.once("SIGTERM", () => {
      void stop();
    });
  } catch (error) {
    await db.close();
    throw error;
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
