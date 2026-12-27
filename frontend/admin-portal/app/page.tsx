"use client";
import { useEffect, useState } from "react";
type Charger = {
  id: string;
  vendor: string | null;
  model: string | null;
  status: string;
  online: boolean;
  last_seen: string | null;
  telemetry_at: string | null;
  telemetry: { powerKw: number; temperature: number } | null;
};
type Session = {
  id: number;
  charger_id: string;
  started_at: string;
  stopped_at: string | null;
  meter_start: number;
  meter_last: number;
  cost_pence: number | null;
  tariff_pence: number;
  payment_state: string;
  currency: string;
};
type Overview = {
  mode: string;
  chargers: Charger[];
  sessions: Session[];
  tariffs: { currency: string; pence_per_kwh: number }[];
};
const money = (pence: number, currency = "GBP") =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
    pence / 100,
  );
const date = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
export default function Dashboard() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy) return;
      busy = true;
      try {
        const response = await fetch("/api/platform/overview", {
          signal: controller.signal,
        });
        const next = await response.json();
        if (!response.ok) throw new Error(next.error);
        setData(next);
        setError("");
        setUpdated(new Date());
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Unable to load platform");
      } finally {
        busy = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  const sessions = data?.sessions ?? [];
  const energy =
    sessions.reduce((sum, s) => sum + s.meter_last - s.meter_start, 0) / 1000;
  const captured = sessions
    .filter((s) => s.payment_state === "captured")
    .reduce((sum, s) => sum + (s.cost_pence ?? 0), 0);
  return (
    <div className="shell">
      <aside>
        <a className="brand" href="/" aria-label="Current home">
          <span className="brand-icon">ϟ</span> current
          <span className="brand-dot">.</span>
        </a>
        <div className="workspace">PILOT WORKSPACE</div>
        <nav>
          <a className="selected" href="#overview">
            <span>◫</span> Overview
          </a>
          <a href="#network">
            <span>⌁</span> Charging network
          </a>
          <a href="/map">
            <span>◎</span> Live map
          </a>
          <a href="#sessions">
            <span>↗</span> Sessions & payments
          </a>
        </nav>
        <div className="aside-bottom">
          <span className="avatar">EV</span>
          <div>
            EV Platform<small>Local development</small>
          </div>
        </div>
      </aside>
      <main id="overview">
        <header>
          <div className="breadcrumb">
            Workspace <span>/</span> Operations
          </div>
          <span className="pilot-tag">
            <i /> Controlled pilot
          </span>
        </header>
        <div className="heading">
          <div>
            <div className="eyebrow">YOUR NETWORK, AT A GLANCE</div>
            <h1>Charging overview</h1>
            <p>Keep your network moving. Every connector, every session.</p>
          </div>
          <a className="outline-button" href="#sessions">
            View sessions <span>↗</span>
          </a>
        </div>
        <div className="notice">
          <span>◈</span>
          <div>
            <strong>Simulation environment</strong>
            <p>
              Virtual chargers and simulated payments. No money is collected.
            </p>
          </div>
          <span className="notice-label">DEVELOPMENT</span>
        </div>
        {error && (
          <div className="error" role="alert">
            {error}
            {data ? " Showing the last successful update." : ""}
          </div>
        )}
        {!data && !error && <p role="status">Connecting to the platform…</p>}
        <section className="metrics" aria-label="Network metrics">
          {[
            [
              "Connected chargers",
              data ? String(data.chargers.filter((c) => c.online).length) : "—",
              `${data?.chargers.length ?? 0} provisioned in this pilot`,
            ],
            [
              "Active sessions",
              data ? String(sessions.filter((s) => !s.stopped_at).length) : "—",
              "Charging right now",
            ],
            [
              "Energy delivered",
              data ? `${energy.toFixed(2)} kWh` : "—",
              "Across the latest 100 sessions",
            ],
            [
              "Simulated revenue",
              data ? money(captured) : "—",
              "Captured · latest 100 sessions",
            ],
          ].map(([label, value, note]) => (
            <article className="metric" key={label}>
              <div>
                {label}
                <span>↗</span>
              </div>
              <strong>{value}</strong>
              <small>{note}</small>
            </article>
          ))}
        </section>
        <section className="network-grid" id="network">
          <article className="panel">
            <div className="panel-heading">
              <div>
                <h2>Charging network</h2>
                <p>Live connection and connector status</p>
              </div>
              <span className="live">
                <i /> {error ? "Update failed" : "Refreshes every 5s"}
              </span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>CHARGE POINT</th>
                    <th>STATUS</th>
                    <th>POWER</th>
                    <th>LAST CONTACT</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.chargers.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.id}</strong>
                        <small>{c.model ?? "Awaiting first connection"}</small>
                      </td>
                      <td>
                        <span
                          className={`status ${!c.online ? "offline" : c.status.toLowerCase()}`}
                        >
                          <i />
                          {c.online ? c.status : "Offline"}
                        </span>
                      </td>
                      <td>
                        {c.online &&
                        c.telemetry &&
                        c.telemetry_at &&
                        Date.now() - new Date(c.telemetry_at).getTime() < 30000
                          ? `${c.telemetry.powerKw.toFixed(2)} kW`
                          : "—"}
                      </td>
                      <td>
                        {c.last_seen ? date(c.last_seen) : "Never connected"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
          <article className="tariff-card">
            <div className="eyebrow">PILOT AC TARIFF</div>
            <div className="tariff-value">
              {data?.tariffs[0] ? `${data.tariffs[0].pence_per_kwh}p` : "—"}
              <span>/ kWh</span>
            </div>
            <p>GBP · Energy only</p>
            <hr />
            <div className="tariff-detail">
              <span>Connector type</span>
              <strong>Type 2 · AC</strong>
            </div>
            <div className="tariff-detail">
              <span>Payment mode</span>
              <strong>Simulated</strong>
            </div>
            <div className="tariff-note">
              The agreed tariff is saved when payment is authorised and retained
              throughout the session.
            </div>
          </article>
        </section>
        <section className="panel" id="sessions">
          <div className="panel-heading">
            <div>
              <h2>Recent sessions</h2>
              <p>Energy delivery and simulated settlement</p>
            </div>
            <span className="count">{sessions.length} sessions</span>
          </div>
          {sessions.length === 0 ? (
            <div className="empty">
              <span>ϟ</span>
              <h3>Your first charge starts here</h3>
              <p>
                Run the charger simulator to see a complete session, from
                authorisation to settlement.
              </p>
              <code>npm run simulate</code>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SESSION</th>
                    <th>CHARGE POINT</th>
                    <th>STARTED</th>
                    <th>ENERGY</th>
                    <th>AMOUNT</th>
                    <th>PAYMENT</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <strong>#{String(s.id).padStart(4, "0")}</strong>
                        <small>
                          {s.stopped_at ? "Completed" : "In progress"}
                        </small>
                      </td>
                      <td>{s.charger_id}</td>
                      <td>{date(s.started_at)}</td>
                      <td>
                        {((s.meter_last - s.meter_start) / 1000).toFixed(2)} kWh
                      </td>
                      <td>
                        {s.cost_pence === null
                          ? "Pending"
                          : money(s.cost_pence, s.currency)}
                      </td>
                      <td>
                        <span className={`status ${s.payment_state}`}>
                          <i />
                          {s.payment_state.replaceAll("_", " ")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <footer>
          <span>OCPP 1.6J · MQTT telemetry · PostgreSQL</span>
          <span>
            {updated
              ? `Updated ${updated.toLocaleTimeString("en-GB")}`
              : "Waiting for connection"}
          </span>
        </footer>
      </main>
    </div>
  );
}
