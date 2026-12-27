import { Pool } from "pg";

export interface Sql {
  query(sql: string, params?: any[]): Promise<{ rows: Record<string, any>[] }>;
}
export interface Database extends Sql {
  transaction<T>(fn: (sql: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export function postgres(url: string): Database {
  const pool = new Pool({ connectionString: url, max: 10 });
  return {
    query: (sql, params) => pool.query(sql, params),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
export const schema = `
CREATE TABLE IF NOT EXISTS chargers (
  id text PRIMARY KEY, vendor text, model text, firmware text,
  status text NOT NULL DEFAULT 'Unavailable', last_seen timestamptz,
  telemetry jsonb, telemetry_at timestamptz
);
CREATE TABLE IF NOT EXISTS tariffs (
  id text PRIMARY KEY, currency text NOT NULL, pence_per_kwh integer NOT NULL CHECK (pence_per_kwh > 0)
);
CREATE TABLE IF NOT EXISTS charger_locations (
  charger_id text PRIMARY KEY REFERENCES chargers(id),
  name text NOT NULL, address text NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  connector_type text NOT NULL DEFAULT 'Type 2',
  max_power_kw double precision NOT NULL DEFAULT 7.36 CHECK (max_power_kw > 0),
  demo_location boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY, charger_id text NOT NULL REFERENCES chargers(id),
  id_tag text NOT NULL UNIQUE, state text NOT NULL CHECK (state IN ('authorised','captured','requires_review','released')),
  hold_pence integer NOT NULL CHECK (hold_pence > 0), captured_pence integer,
  tariff_pence integer NOT NULL, currency text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  idempotency_key text NOT NULL UNIQUE
);
CREATE UNIQUE INDEX IF NOT EXISTS one_authorisation ON payments(charger_id) WHERE state = 'authorised';
CREATE TABLE IF NOT EXISTS sessions (
  id serial PRIMARY KEY, charger_id text NOT NULL REFERENCES chargers(id), connector_id integer NOT NULL CHECK (connector_id = 1),
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id), id_tag text NOT NULL,
  started_at timestamptz NOT NULL, stopped_at timestamptz,
  meter_start integer NOT NULL CHECK (meter_start >= 0), meter_last integer NOT NULL,
  meter_stop integer, last_meter_at timestamptz NOT NULL,
  tariff_pence integer NOT NULL, currency text NOT NULL, cost_pence integer,
  CHECK (meter_last >= meter_start), CHECK (meter_stop IS NULL OR meter_stop >= meter_last)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_session ON sessions(charger_id, connector_id) WHERE stopped_at IS NULL;
CREATE TABLE IF NOT EXISTS meter_readings (
  session_id integer NOT NULL REFERENCES sessions(id), timestamp timestamptz NOT NULL, energy_wh integer NOT NULL,
  PRIMARY KEY(session_id, timestamp)
);
CREATE TABLE IF NOT EXISTS ocpp_messages (
  charger_id text NOT NULL REFERENCES chargers(id), message_id text NOT NULL,
  request jsonb NOT NULL, response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(charger_id, message_id)
);
CREATE TABLE IF NOT EXISTS kiosk_visits (
  id uuid PRIMARY KEY, token_hash text NOT NULL UNIQUE,
  charger_id text NOT NULL REFERENCES chargers(id), tariff_pence integer NOT NULL,
  currency text NOT NULL, payment_id uuid UNIQUE REFERENCES payments(id),
  detached boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours'
);
CREATE TABLE IF NOT EXISTS kiosk_commands (
  id uuid PRIMARY KEY, visit_id uuid NOT NULL REFERENCES kiosk_visits(id),
  action text NOT NULL CHECK (action IN ('start','stop')),
  state text NOT NULL CHECK (state IN ('sent','accepted','rejected','uncertain')),
  requested_at timestamptz NOT NULL DEFAULT now(), detail text,
  UNIQUE(visit_id,action)
);
INSERT INTO tariffs(id, currency, pence_per_kwh) VALUES ('pilot-ac', 'GBP', 45) ON CONFLICT DO NOTHING;
`;
export async function migrate(db: Database, chargerId: string) {
  await db.transaction(async (sql) => {
    for (const statement of schema
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean))
      await sql.query(statement);
  });
  await db.query(
    "INSERT INTO chargers(id) VALUES ($1) ON CONFLICT DO NOTHING",
    [chargerId],
  );
  await db.query(
    `INSERT INTO charger_locations(charger_id,name,address,latitude,longitude)
     VALUES ($1,'London demo site','Illustrative location · not a public charging station',51.5074,-0.1278)
     ON CONFLICT DO NOTHING`,
    [chargerId],
  );
}
