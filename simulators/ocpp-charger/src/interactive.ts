import { InteractiveStation } from "./station";
async function main() {
  if (!process.env.DEVICE_PASSWORD)
    throw new Error("Copy .env.example to .env first");
  const station = await new InteractiveStation({
    url: process.env.OCPP_URL ?? "ws://127.0.0.1:3001/ocpp/EVSE-001",
    chargerId: process.env.CHARGER_ID ?? "EVSE-001",
    password: process.env.DEVICE_PASSWORD,
    mqttUrl: process.env.MQTT_URL,
  }).start();
  console.log(
    "Interactive virtual charger ready. Open http://localhost:3000/kiosk. Energy and payments are simulated.",
  );
  process.once("SIGINT", () => void station.close());
  process.once("SIGTERM", () => void station.close());
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
