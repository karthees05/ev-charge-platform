export type ChargePoint = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  connectorId: number;
  connectorType: string;
  maxPowerKw: number;
  demoLocation: boolean;
  online: boolean;
  lastSeen: string | null;
  status: string;
  reportedStatus: string;
  powerKw: number | null;
  activeSession: {
    startedAt: string;
    energyKwh: number;
    meterUpdatedAt: string;
  } | null;
};
export type Snapshot = {
  mode: string;
  updatedAt: string;
  points: ChargePoint[];
  unmappedCount: number;
};
export function statusClass(status: string) {
  return status === "Available"
    ? "available"
    : status === "Charging"
      ? "charging"
      : status === "Faulted"
        ? "faulted"
        : status === "Offline"
          ? "offline"
          : "occupied";
}
