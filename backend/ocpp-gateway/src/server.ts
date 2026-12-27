import "reflect-metadata";
import {
  Controller,
  Get,
  Post,
  Body,
  Headers,
  Req,
  Module,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  HttpException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { connect } from "mqtt";
import { z } from "zod";
import { Database } from "./database";
import { Platform } from "./platform";
import { ProtocolError } from "./protocol";
import { CommandGateway } from "./commands";
import { Kiosk, KioskError } from "./kiosk";

export interface Config {
  apiKey: string;
  devicePassword: string;
  chargerId: string;
  mqttUrl?: string;
  host: string;
  port: number;
}
function equal(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
const authorisation = z
  .object({
    chargerId: z.string().min(1).max(64),
    holdPence: z.number().int().min(1).max(100000),
  })
  .strict();
const telemetry = z
  .object({
    chargerId: z.string(),
    connectorId: z.literal(1),
    status: z.string().max(32),
    voltage: z.number().min(0).max(1000),
    current: z.number().min(0).max(200),
    powerKw: z.number().min(0).max(100),
    sessionEnergyKwh: z.number().min(0),
    temperature: z.number().min(-60).max(150),
    firmwareVersion: z.string().max(50),
  })
  .strict();

export async function startServer(db: Database, config: Config) {
  const platform = new Platform(db);
  const commands = new CommandGateway();
  const kiosk = new Kiosk(db, platform, commands, config.chargerId);
  @Controller()
  class ApiController {
    @Get("health") async health() {
      await db.query("SELECT 1");
      return { status: "ok", mode: "simulation" };
    }
    private check(req: IncomingMessage) {
      if (!equal(String(req.headers["x-api-key"] ?? ""), config.apiKey))
        throw new UnauthorizedException();
    }
    @Get("api/overview") async overview(@Req() req: IncomingMessage) {
      this.check(req);
      return platform.overview();
    }
    @Get("api/map") async mapSnapshot(@Req() req: IncomingMessage) {
      this.check(req);
      return platform.mapSnapshot();
    }
    private async customer(
      req: IncomingMessage,
      run: (token: string, id: string) => Promise<any>,
    ) {
      this.check(req);
      const token = String(req.headers["x-kiosk-token"] ?? "");
      const id = String(req.headers["x-kiosk-visit"] ?? "");
      if (!z.uuid().safeParse(id).success || !/^[a-f0-9]{64}$/.test(token))
        throw new UnauthorizedException("Customer visit required");
      try {
        return await run(token, id);
      } catch (error) {
        if (error instanceof KioskError)
          throw new HttpException(error.message, error.status);
        throw error;
      }
    }
    @Get("api/kiosk/chargers") async kioskChargers(
      @Req() req: IncomingMessage,
    ) {
      this.check(req);
      return kiosk.chargers();
    }
    @Post("api/kiosk/visit") async kioskVisit(
      @Req() req: IncomingMessage,
      @Body() body: unknown,
    ) {
      this.check(req);
      const parsed = z
        .object({
          chargerId: z.literal(config.chargerId),
          tariffPence: z.number().int().positive(),
          currency: z.literal("GBP"),
          accepted: z.literal(true),
        })
        .strict()
        .safeParse(body);
      if (!parsed.success)
        throw new BadRequestException(
          "Select this kiosk charger and explicitly agree to its displayed tariff.",
        );
      try {
        return await kiosk.create(
          parsed.data.chargerId,
          parsed.data.tariffPence,
          parsed.data.currency,
        );
      } catch (error) {
        if (error instanceof KioskError)
          throw new HttpException(error.message, error.status);
        throw error;
      }
    }
    @Get("api/kiosk/visit") async kioskStatus(@Req() req: IncomingMessage) {
      return this.customer(req, (token, id) => kiosk.view(token, id));
    }
    @Post("api/kiosk/authorise") async kioskAuthorise(
      @Req() req: IncomingMessage,
      @Body() body: unknown,
    ) {
      const parsed = z
        .object({ outcome: z.enum(["approved", "declined"]) })
        .strict()
        .safeParse(body);
      if (!parsed.success)
        throw new BadRequestException("Simulation payment outcome required.");
      return this.customer(req, (token, id) =>
        kiosk.authorise(token, id, parsed.data.outcome),
      );
    }
    @Post("api/kiosk/start") async kioskStart(@Req() req: IncomingMessage) {
      return this.customer(req, (token, id) =>
        kiosk.request(token, id, "start"),
      );
    }
    @Post("api/kiosk/stop") async kioskStop(@Req() req: IncomingMessage) {
      return this.customer(req, (token, id) =>
        kiosk.request(token, id, "stop"),
      );
    }
    @Post("api/kiosk/reset") async kioskReset(@Req() req: IncomingMessage) {
      return this.customer(req, (token, id) => kiosk.reset(token, id));
    }
    @Get("api/kiosk/receipt") async kioskReceipt(@Req() req: IncomingMessage) {
      return this.customer(req, (token, id) => kiosk.receipt(token, id));
    }
    @Post("api/demo/authorisations") async authorise(
      @Req() req: IncomingMessage,
      @Body() body: unknown,
      @Headers("idempotency-key") key?: string,
    ) {
      this.check(req);
      const parsed = authorisation.safeParse(body);
      if (!parsed.success || !key || key.length > 100)
        throw new BadRequestException(
          "Valid chargerId, holdPence and Idempotency-Key required",
        );
      try {
        return await platform.authorise(
          parsed.data.chargerId,
          key,
          parsed.data.holdPence,
        );
      } catch (error) {
        if (error instanceof ProtocolError)
          throw new ConflictException(error.message);
        throw error;
      }
    }
  }
  @Module({ controllers: [ApiController] })
  class AppModule {}
  const app = await NestFactory.create(AppModule, {
    logger: ["error", "warn", "log"],
    bodyParser: true,
  });
  app.use((req: any, res: any, next: () => void) => {
    if (req.url.startsWith("/api/kiosk") || req.url.startsWith("/api/map"))
      res.setHeader("Cache-Control", "no-store");
    next();
  });
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
    handleProtocols: (protocols) =>
      protocols.has("ocpp1.6") ? "ocpp1.6" : false,
  });
  const sockets = new Map<string, WebSocket>();
  app
    .getHttpServer()
    .on("upgrade", (req: IncomingMessage, socket: any, head: Buffer) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const expected = `Basic ${Buffer.from(`${config.chargerId}:${config.devicePassword}`).toString("base64")}`;
      if (
        url.pathname !== `/ocpp/${config.chargerId}` ||
        !equal(String(req.headers.authorization ?? ""), expected) ||
        !String(req.headers["sec-websocket-protocol"] ?? "")
          .split(",")
          .map((x) => x.trim())
          .includes("ocpp1.6")
      ) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      if (sockets.has(config.chargerId)) {
        socket.write("HTTP/1.1 409 Conflict\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
    });
  wss.on("connection", (ws: WebSocket) => {
    sockets.set(config.chargerId, ws);
    commands.attach(config.chargerId, ws);
    let queue = Promise.resolve();
    let pending = 0;
    let alive = true;
    ws.on("pong", () => {
      alive = true;
    });
    const timer = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 30000);
    ws.on("message", (raw, isBinary) => {
      if (!isBinary) {
        try {
          if (commands.response(ws, JSON.parse(raw.toString()))) return;
        } catch {
          /* Normal CALL validation handles malformed JSON below. */
        }
      }
      if (++pending > 100) {
        ws.close(1008, "Too many pending messages");
        return;
      }
      queue = queue
        .then(async () => {
          if (isBinary) {
            ws.close(1003, "JSON text frames required");
            return;
          }
          let frame: unknown;
          try {
            frame = JSON.parse(raw.toString());
          } catch {
            ws.close(1007, "Invalid JSON");
            return;
          }
          if (
            !Array.isArray(frame) ||
            frame.length !== 4 ||
            frame[0] !== 2 ||
            typeof frame[1] !== "string" ||
            frame[1].length < 1 ||
            frame[1].length > 36 ||
            typeof frame[2] !== "string"
          ) {
            ws.close(1002, "Expected OCPP CALL [2,id,action,payload]");
            return;
          }
          const response = await platform.call(
            config.chargerId,
            frame[1],
            frame[2],
            frame[3],
          );
          if (ws.readyState === WebSocket.OPEN)
            ws.send(JSON.stringify(response));
        })
        .catch((error) => {
          console.error(
            "WebSocket processing error",
            error instanceof Error ? error.message : "Unknown",
          );
          ws.close(1011, "Processing failed");
        })
        .finally(() => {
          pending--;
        });
    });
    ws.on("error", () => {});
    ws.on("close", () => {
      clearInterval(timer);
      commands.detach(config.chargerId, ws);
      if (sockets.get(config.chargerId) === ws)
        sockets.delete(config.chargerId);
    });
  });
  // Telemetry never changes transaction, financial or electrical state.
  const mqtt = config.mqttUrl
    ? connect(config.mqttUrl, {
        clientId: `csms-${config.chargerId}`,
        reconnectPeriod: 2000,
      })
    : undefined;
  mqtt?.on("connect", () =>
    mqtt.subscribe(`evse/UK/${config.chargerId}/telemetry`, { qos: 1 }),
  );
  mqtt?.on("error", (error) => console.error("MQTT:", error.message));
  mqtt?.on("message", (_topic, payload) => {
    if (payload.length > 16384) return;
    try {
      const data = telemetry.safeParse(JSON.parse(payload.toString()));
      if (!data.success || data.data.chargerId !== config.chargerId) return;
      void db
        .query(
          "UPDATE chargers SET telemetry=$2,telemetry_at=now() WHERE id=$1",
          [config.chargerId, JSON.stringify(data.data)],
        )
        .catch((error) =>
          console.error("Telemetry persistence:", error.message),
        );
    } catch {
      /* Malformed diagnostics are ignored. */
    }
  });
  await app.listen(config.port, config.host);
  return {
    app,
    platform,
    port: app.getHttpServer().address().port as number,
    async close() {
      await mqtt?.endAsync();
      for (const ws of sockets.values()) ws.terminate();
      wss.close();
      await app.close();
    },
  };
}
