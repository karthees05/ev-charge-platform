"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { ChargePoint, Snapshot, statusClass } from "./types";
import "./map.css";
const ChargingMap = dynamic(() => import("./charging-map"), {
  ssr: false,
  loading: () => <div className="map-loading">Loading interactive map…</div>,
});
const filters = [
  "All",
  "Available",
  "Charging",
  "Reserved",
  "Offline",
  "Faulted",
  "Other",
];
const timestamp = (value: string | null) =>
  value ? new Date(value).toLocaleTimeString("en-GB") : "Never";
export default function LiveMap() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState<string | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const [now, setNow] = useState(Date.now());
  const onSelect = useCallback((id: string) => setSelected(id), []);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy) return;
      busy = true;
      try {
        const response = await fetch("/api/map", {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(8000),
          ]),
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error ?? "Live updates unavailable.");
        setSnapshot(data);
        setError("");
        setNow(Date.now());
      } catch (e) {
        if (!controller.signal.aborted)
          setError(
            e instanceof Error ? e.message : "Live updates unavailable.",
          );
      } finally {
        busy = false;
      }
    }
    void refresh();
    const timer = setInterval(() => {
      setNow(Date.now());
      void refresh();
    }, 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  const stale =
    Boolean(error) ||
    Boolean(snapshot && now - new Date(snapshot.updatedAt).getTime() > 15000);
  const points = snapshot?.points ?? [];
  const visible = points.filter((p) => {
    const matches = `${p.id} ${p.name} ${p.address}`
      .toLowerCase()
      .includes(query.trim().toLowerCase());
    return (
      matches &&
      (filter === "All" ||
        (filter === "Other"
          ? !filters.includes(p.status)
          : p.status === filter))
    );
  });
  const point: ChargePoint | undefined = visible.find((p) => p.id === selected);
  return (
    <div className="live-map-page">
      <header className="map-header">
        <a className="brand" href="/">
          <span className="brand-icon">ϟ</span> current
          <span className="brand-dot">.</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="/">Overview</a>
          <a href="/map" aria-current="page">
            Live map
          </a>
          <a href="/kiosk">Customer kiosk</a>
        </nav>
        <span
          className={`map-freshness ${stale ? "is-stale" : ""}`}
          role="status"
        >
          {stale
            ? "Updates interrupted"
            : snapshot
              ? "Updates every 5s"
              : "Connecting…"}
        </span>
      </header>
      <main className="map-main">
        <div className="map-title">
          <div>
            <div className="eyebrow">EXPLORE YOUR NETWORK</div>
            <h1>Find a charging point</h1>
            <p>Availability and active charging, in one view.</p>
          </div>
          <div className="map-stat">
            <strong>{points.filter((p) => p.activeSession).length}</strong>{" "}
            active sessions <span>·</span>{" "}
            <strong>
              {stale
                ? "—"
                : points.filter((p) => p.status === "Available").length}
            </strong>{" "}
            available
          </div>
        </div>
        <div className="map-demo">
          <strong>Simulation network</strong> · Locations marked “Demo” are
          illustrative. These are our own chargers, not the Zapmap network.
        </div>
        {error && (
          <div className="error" role="alert">
            {error}{" "}
            {snapshot
              ? "Showing the last snapshot; availability is unconfirmed."
              : "No charging-point data is available yet."}
          </div>
        )}
        <section
          className="map-workspace"
          aria-label="Charging network explorer"
        >
          <section
            className="map-sidebar"
            aria-label="Station search and results"
          >
            <label className="map-search">
              Search charging points
              <input
                type="search"
                placeholder="Station name, ID or location"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div
              className="map-filters"
              role="group"
              aria-label="Filter by status"
            >
              {filters.map((value) => (
                <button
                  key={value}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {value}
                </button>
              ))}
            </div>
            <div className="map-result-heading">
              <strong>
                {visible.length} charging{" "}
                {visible.length === 1 ? "point" : "points"}
              </strong>
              <button onClick={() => setFitKey((k) => k + 1)}>
                Fit results
              </button>
            </div>
            {!snapshot && !error && <p role="status">Loading your network…</p>}
            {snapshot && !visible.length && (
              <div className="map-empty">
                <h2>No charging points found</h2>
                <p>
                  {points.length
                    ? "Try a different search or status filter."
                    : "No stations have mapped locations yet."}
                </p>
                <button
                  onClick={() => {
                    setQuery("");
                    setFilter("All");
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
            <div className="map-results">
              {visible.map((p) => (
                <button
                  className={`map-station ${p.id === selected ? "is-selected" : ""}`}
                  aria-pressed={p.id === selected}
                  aria-label={`View ${p.id}`}
                  key={p.id}
                  onClick={() => onSelect(p.id)}
                >
                  <span className="map-station-top">
                    <strong>{p.name}</strong>
                    <span
                      className={`map-status ${stale ? "offline" : statusClass(p.status)}`}
                    >
                      {stale ? "Unconfirmed" : p.status}
                    </span>
                  </span>
                  <span className="map-station-id">
                    {p.id} · Connector {p.connectorId}{" "}
                    {p.demoLocation && <em>Demo</em>}
                  </span>
                  <span>
                    {p.connectorType} · up to {p.maxPowerKw} kW
                  </span>
                  {p.activeSession && (
                    <span className="map-session-summary">
                      Active session · {p.activeSession.energyKwh.toFixed(3)}{" "}
                      kWh reported
                    </span>
                  )}
                </button>
              ))}
            </div>
            {snapshot && snapshot.unmappedCount > 0 && (
              <p className="unmapped-note">
                {snapshot.unmappedCount} station(s) have no location and cannot
                be plotted.
              </p>
            )}
          </section>
          <section className="map-view" aria-label="Map and selected station">
            <ChargingMap
              points={visible}
              selected={point?.id ?? null}
              onSelect={onSelect}
              fitKey={fitKey}
              stale={stale}
            />
            <div className="map-legend" aria-label="Map legend">
              {["Available", "Charging", "Reserved", "Offline", "Faulted"].map(
                (s) => (
                  <span key={s}>
                    <span className={`legend-dot ${statusClass(s)}`} />
                    {s}
                  </span>
                ),
              )}
            </div>
            {point && (
              <article
                className="map-detail"
                aria-label="Selected charging point"
              >
                <div className="map-detail-heading">
                  <div>
                    <div className="eyebrow">
                      {point.demoLocation
                        ? "ILLUSTRATIVE DEMO LOCATION"
                        : "CHARGING LOCATION"}
                    </div>
                    <h2>{point.name}</h2>
                    <p>
                      {point.id} · Connector {point.connectorId}
                    </p>
                  </div>
                  <button
                    aria-label="Close station details"
                    onClick={() => setSelected(null)}
                  >
                    ×
                  </button>
                </div>
                <p>{point.address}</p>
                <dl>
                  <div>
                    <dt>Status</dt>
                    <dd>
                      {stale ? "Unconfirmed — last snapshot" : point.status}
                    </dd>
                  </div>
                  <div>
                    <dt>Connector</dt>
                    <dd>
                      {point.connectorType} · {point.maxPowerKw} kW maximum
                    </dd>
                  </div>
                  <div>
                    <dt>Last station contact</dt>
                    <dd>{timestamp(point.lastSeen)}</dd>
                  </div>
                  <div>
                    <dt>Reported power</dt>
                    <dd>
                      {!stale && point.powerKw !== null
                        ? `${point.powerKw.toFixed(2)} kW`
                        : "Not available"}
                    </dd>
                  </div>
                </dl>
                {point.activeSession ? (
                  <div className="map-active-session">
                    <h3>Active charging session</h3>
                    <p>
                      {!point.online || stale
                        ? "Last reported session; current charging cannot be confirmed."
                        : "A transaction is open at this station."}
                    </p>
                    <dl>
                      <div>
                        <dt>Started</dt>
                        <dd>
                          {new Date(
                            point.activeSession.startedAt,
                          ).toLocaleString("en-GB")}
                        </dd>
                      </div>
                      <div>
                        <dt>Energy reported</dt>
                        <dd data-testid="map-session-energy">
                          {point.activeSession.energyKwh.toFixed(3)} kWh
                        </dd>
                      </div>
                      <div>
                        <dt>Meter updated</dt>
                        <dd>{timestamp(point.activeSession.meterUpdatedAt)}</dd>
                      </div>
                    </dl>
                  </div>
                ) : (
                  <p>No active transaction reported.</p>
                )}
                <p className="map-privacy">
                  Read-only station information. Customer details and session
                  controls are private.
                </p>
              </article>
            )}
          </section>
        </section>
        <footer>
          <span>
            Last platform update:{" "}
            {snapshot
              ? new Date(snapshot.updatedAt).toLocaleTimeString("en-GB")
              : "Waiting…"}
            {stale ? " · Status unconfirmed" : ""}
          </span>
          <a
            href="https://www.openstreetmap.org/fixthemap"
            target="_blank"
            rel="noreferrer"
          >
            Report a basemap issue ↗
          </a>
        </footer>
      </main>
    </div>
  );
}
