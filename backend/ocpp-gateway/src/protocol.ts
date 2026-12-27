import { z } from "zod";

const timestamp = z.iso.datetime({ offset: true });
const meter = z.number().int().min(0).max(2147483647);
export const statuses = [
  "Available",
  "Preparing",
  "Charging",
  "SuspendedEVSE",
  "SuspendedEV",
  "Finishing",
  "Reserved",
  "Unavailable",
  "Faulted",
] as const;
const errorCodes = [
  "ConnectorLockFailure",
  "EVCommunicationError",
  "GroundFailure",
  "HighTemperature",
  "InternalError",
  "LocalListConflict",
  "NoError",
  "OtherError",
  "OverCurrentFailure",
  "OverVoltage",
  "PowerMeterFailure",
  "PowerSwitchFailure",
  "ReaderFailure",
  "ResetFailure",
  "UnderVoltage",
  "WeakSignal",
] as const;
const tag = z.string().min(1).max(20);
export const payloads = {
  BootNotification: z.object({
    chargePointVendor: z.string().min(1).max(20),
    chargePointModel: z.string().min(1).max(20),
    firmwareVersion: z.string().max(50).optional(),
    chargePointSerialNumber: z.string().max(25).optional(),
  }),
  Heartbeat: z.object({}),
  StatusNotification: z.object({
    connectorId: z.number().int().min(0).max(1),
    status: z.enum(statuses),
    errorCode: z.enum(errorCodes),
    timestamp: timestamp.optional(),
  }),
  Authorize: z.object({ idTag: tag }),
  StartTransaction: z.object({
    connectorId: z.literal(1),
    idTag: tag,
    meterStart: meter,
    timestamp,
    reservationId: z.number().int().optional(),
  }),
  MeterValues: z.object({
    connectorId: z.literal(1),
    transactionId: z.number().int().positive(),
    meterValue: z
      .array(
        z.object({
          timestamp,
          sampledValue: z
            .array(
              z.object({
                value: z.string(),
                measurand: z.string().optional(),
                unit: z.string().optional(),
                context: z.string().optional(),
                format: z.enum(["Raw", "SignedData"]).optional(),
                phase: z.string().optional(),
                location: z.string().optional(),
              }),
            )
            .min(1)
            .max(32),
        }),
      )
      .min(1)
      .max(100),
  }),
  StopTransaction: z.object({
    transactionId: z.number().int().positive(),
    meterStop: meter,
    timestamp,
    idTag: tag.optional(),
    reason: z.string().optional(),
  }),
};
export class ProtocolError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function validate(action: string, body: unknown): any {
  if (!(action in payloads) || !Object.hasOwn(payloads, action))
    throw new ProtocolError("NotImplemented", `Unsupported action: ${action}`);
  const parsed = payloads[action as keyof typeof payloads].safeParse(body);
  if (!parsed.success)
    throw new ProtocolError(
      "FormationViolation",
      parsed.error.issues.map((x) => x.message).join("; "),
    );
  return parsed.data;
}
export function energyWh(sample: {
  value: string;
  unit?: string;
  format?: string;
}): number {
  if (sample.format === "SignedData")
    throw new ProtocolError(
      "PropertyConstraintViolation",
      "Signed meter data is not supported by the pilot",
    );
  if (sample.unit && !["Wh", "kWh"].includes(sample.unit))
    throw new ProtocolError(
      "PropertyConstraintViolation",
      "Energy readings must use Wh or kWh",
    );
  if (!/^\d+(\.\d+)?$/.test(sample.value))
    throw new ProtocolError(
      "PropertyConstraintViolation",
      "Invalid energy reading",
    );
  const value = Number(sample.value) * (sample.unit === "kWh" ? 1000 : 1);
  if (!Number.isSafeInteger(value) || value > 2147483647)
    throw new ProtocolError(
      "PropertyConstraintViolation",
      "Energy must resolve to integer Wh",
    );
  return value;
}
export function costPence(energy: number, rate: number): number {
  return Number((BigInt(energy) * BigInt(rate) + 500n) / 1000n);
}
