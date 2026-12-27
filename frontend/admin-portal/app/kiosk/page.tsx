"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import "./kiosk.css";
type Charger = {
  id: string;
  connectorId: number;
  name: string;
  status: string;
  online: boolean;
  available: boolean;
};
type Catalog = {
  mode: string;
  holdPence: number;
  tariff: { pence_per_kwh: number; currency: string };
  chargers: Charger[];
};
type Visit = {
  id: string;
  chargerId: string;
  state: string;
  tariffPence: number;
  currency: string;
  holdPence: number;
  paymentState: string | null;
  capturedPence: number | null;
  energyWh: number;
  estimatedPence: number;
  costPence: number | null;
  startedAt: string | null;
  stoppedAt: string | null;
  powerKw: number | null;
  online: boolean;
  commands: { action: string; state: string; detail: string | null }[];
};
const money = (p: number) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(
    p / 100,
  );
const IDLE = 90000,
  WARNING = 15000,
  RECEIPT = 30000;
export default function Kiosk() {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [selected, setSelected] = useState<Charger | null>(null),
    [agreed, setAgreed] = useState(false),
    [visit, setVisit] = useState<Visit | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [countdown, setCountdown] = useState<number | null>(null),
    [leaving, setLeaving] = useState(false),
    [ready, setReady] = useState(false);
  const selection = useRef<Charger | null>(null);
  selection.current = selected;
  const current = useRef<Visit | null>(null),
    generation = useRef(0),
    activity = useRef(Date.now()),
    completed = useRef<number | null>(null),
    abort = useRef(new AbortController()),
    channel = useRef<BroadcastChannel | null>(null);
  current.current = visit;
  const apply = useCallback((v: Visit) => {
    current.current = v;
    setVisit(v);
    if (v.state === "completed" && !completed.current)
      completed.current = Date.now();
  }, []);
  async function api(
    action: string,
    method = "GET",
    body?: unknown,
    id = current.current?.id,
  ) {
    const response = await fetch(`/api/kiosk/${action}`, {
      method,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(id ? { "X-Kiosk-Visit": id } : {}),
      },
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
      signal: abort.current.signal,
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error ?? "The request failed. Please try again.");
    return data;
  }
  const reset = useCallback(async (broadcast = true) => {
    const previous = current.current;
    generation.current++;
    abort.current.abort();
    abort.current = new AbortController();
    current.current = null;
    completed.current = null;
    activity.current = Date.now();
    setVisit(null);
    setSelected(null);
    setAgreed(false);
    setError("");
    setBusy(false);
    setCountdown(null);
    setLeaving(false);
    setReady(false);
    if (broadcast) channel.current?.postMessage("reset");
    try {
      await fetch("/api/kiosk/reset", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(previous ? { "X-Kiosk-Visit": previous.id } : {}),
        },
        body: "{}",
        cache: "no-store",
      });
    } finally {
      setReady(true);
    }
  }, []);
  useEffect(() => {
    channel.current = new BroadcastChannel("ev-kiosk-privacy");
    channel.current.onmessage = () => {
      generation.current++;
      abort.current.abort();
      abort.current = new AbortController();
      current.current = null;
      completed.current = null;
      setVisit(null);
      setSelected(null);
      setAgreed(false);
      setError("");
      setBusy(false);
      setCountdown(null);
      setLeaving(false);
      activity.current = Date.now();
    };
    void reset().catch(() => {});
    const touch = () => {
      activity.current = Date.now();
      setCountdown(null);
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void reset().catch(() => {});
    };
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    window.addEventListener("pageshow", restore);
    const privacy = setInterval(() => {
      const elapsed = Date.now() - activity.current;
      const receiptRemaining = completed.current
        ? RECEIPT - (Date.now() - completed.current)
        : Infinity;
      const left = Math.min(IDLE - elapsed, receiptRemaining);
      if (left <= 0) {
        void reset().catch(() => {});
        return;
      }
      if ((current.current || selection.current) && left <= WARNING)
        setCountdown(Math.ceil(left / 1000));
    }, 1000);
    return () => {
      clearInterval(privacy);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      window.removeEventListener("pageshow", restore);
      abort.current.abort();
      channel.current?.close();
    };
    // selected is read through the visit UI; idle reset also covers pre-authorisation selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reset]);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false,
      running = false;
    async function refresh() {
      if (running) return;
      running = true;
      const stamp = generation.current;
      try {
        const c = await api("chargers");
        if (!cancelled && stamp === generation.current) setCatalog(c);
        const v = current.current;
        if (v) {
          const next = await api("visit", "GET", undefined, v.id);
          if (!cancelled && stamp === generation.current) {
            apply(next);
            setError((previous) =>
              previous.includes("service is unavailable") ||
              previous === "Failed to fetch"
                ? ""
                : previous,
            );
          }
        }
      } catch (e) {
        if (
          !cancelled &&
          stamp === generation.current &&
          !(e instanceof DOMException && e.name === "AbortError")
        )
          setError(
            e instanceof Error
              ? e.message
              : "Connection lost. Check your vehicle.",
          );
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, apply]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    const stamp = generation.current;
    try {
      await action();
    } catch (e) {
      if (stamp === generation.current)
        setError(
          e instanceof Error ? e.message : "Unable to complete this request.",
        );
    } finally {
      if (stamp === generation.current) setBusy(false);
    }
  }
  async function begin() {
    if (!selected || !catalog || !agreed) return;
    const stamp = generation.current;
    const v = await api("visit", "POST", {
      chargerId: selected.id,
      tariffPence: catalog.tariff.pence_per_kwh,
      currency: catalog.tariff.currency,
      accepted: true,
    });
    if (stamp === generation.current) apply(v);
  }
  async function action(name: string, body?: unknown) {
    const stamp = generation.current;
    const v = await api(name, "POST", body);
    if (stamp === generation.current) apply(v);
  }
  async function download() {
    const stamp = generation.current;
    const receipt = await api("receipt");
    if (stamp !== generation.current) return;
    const text = [
      "CURRENT — SIMULATED CHARGING RECEIPT",
      receipt.notice,
      `Reference: ${receipt.reference}`,
      `Charger: ${receipt.chargerId} / connector ${receipt.connectorId}`,
      `Started: ${receipt.startedAt}`,
      `Stopped: ${receipt.stoppedAt}`,
      `Energy: ${(receipt.energyWh / 1000).toFixed(3)} kWh`,
      `Agreed rate: ${receipt.tariffPence}p/kWh`,
      `Final cost: ${money(receipt.costPence)}`,
      `Payment state: ${receipt.paymentState}`,
      `Simulated capture: ${receipt.capturedPence === null ? "Not captured" : money(receipt.capturedPence)}`,
      `Unused hold released: ${money(receipt.releasedPence)}`,
    ].join("\n");
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${receipt.reference}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const state = visit?.state ?? "select";
  const waiting = ["starting", "stopping"].includes(state);
  const active = ["starting", "charging", "stopping"].includes(state);
  const lastCommand = visit?.commands.at(-1);
  const locked = lastCommand?.state === "uncertain";
  return (
    <div className="kiosk">
      <header className="kiosk-header">
        <a className="kiosk-brand" href="/kiosk">
          ϟ current.
        </a>
        <span>Customer charging kiosk</span>
        <span className="kiosk-demo">SIMULATION · NO MONEY COLLECTED</span>
      </header>
      <main className="kiosk-main" inert={countdown !== null || leaving}>
        <div className="kiosk-intro">
          <p className="kiosk-eyebrow">PLUG IN. CHARGE. GO.</p>
          <h1>
            {state === "completed"
              ? "Your charge is complete"
              : active
                ? "Your charging session"
                : "Let’s get you charging"}
          </h1>
          <p>
            {active
              ? "Charging status is confirmed by the station. Local vehicle and charger safety controls always apply."
              : "Choose your connector, agree to the price, and authorise a simulated payment."}
          </p>
        </div>
        <ol className="kiosk-steps" aria-label="Charging steps">
          {[
            "Select charger",
            "Agree tariff",
            "Authorise",
            "Charge",
            "Receipt",
          ].map((label, i) => (
            <li
              key={label}
              className={
                (state === "select"
                  ? selected
                    ? 1
                    : 0
                  : state === "selected"
                    ? 2
                    : state === "completed"
                      ? 4
                      : 3) === i
                  ? "current"
                  : ""
              }
            >
              <span>{i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
        {error && (
          <div role="alert" className="kiosk-error">
            {error}
            <p>
              Check your vehicle if a start or stop could not be confirmed.
              Retrying a confirmed request does not create another transaction.
            </p>
          </div>
        )}
        {!ready ? (
          <section className="kiosk-card">
            <p role="status">Preparing a private customer session…</p>
          </section>
        ) : !visit ? (
          <div className="kiosk-columns">
            <section className="kiosk-card">
              <h2>1. Select your charger</h2>
              <p>Plug in your vehicle before requesting charging.</p>
              {!catalog ? (
                <p role="status">Checking the charging network…</p>
              ) : (
                catalog.chargers.map((c) => (
                  <button
                    className={`charger-choice ${selected?.id === c.id ? "chosen" : ""}`}
                    key={c.id}
                    disabled={!c.available || busy}
                    onClick={() => {
                      setSelected(c);
                      setAgreed(false);
                      activity.current = Date.now();
                    }}
                  >
                    <span className="charger-symbol">ϟ</span>
                    <span>
                      <strong>
                        {c.id} · Connector {c.connectorId}
                      </strong>
                      <small>Type 2 · AC · {c.name}</small>
                    </span>
                    <span className="kiosk-status">
                      {c.available
                        ? "Available"
                        : !c.online
                          ? "Offline"
                          : c.status}
                    </span>
                  </button>
                ))
              )}
              <p className="kiosk-note">
                Unavailable connectors cannot be selected. The price and
                availability are checked again before authorisation.
              </p>
            </section>
            <section className="kiosk-card">
              <h2>2. Review the tariff</h2>
              <div className="kiosk-rate">
                {catalog?.tariff.pence_per_kwh ?? "—"}p<span>/kWh</span>
              </div>
              <p>GBP · Energy-only simulated tariff</p>
              <dl>
                <div>
                  <dt>Demo preauthorisation</dt>
                  <dd>{money(catalog?.holdPence ?? 2000)}</dd>
                </div>
                <div>
                  <dt>Final amount</dt>
                  <dd>Based on station meter readings</dd>
                </div>
                <div>
                  <dt>Unused hold</dt>
                  <dd>Released after settlement</dd>
                </div>
              </dl>
              <label className="kiosk-consent">
                <input
                  type="checkbox"
                  checked={agreed}
                  disabled={!selected || busy}
                  onChange={(e) => setAgreed(e.target.checked)}
                />
                I agree to {catalog?.tariff.pence_per_kwh ?? "—"}p/kWh and the
                £20 simulated hold.
              </label>
              <button
                className="kiosk-primary"
                disabled={!selected || !agreed || busy}
                onClick={() => void run(begin)}
              >
                {busy ? "Preparing…" : "Continue to authorisation"}
              </button>
            </section>
          </div>
        ) : (
          <section className="kiosk-card kiosk-session">
            <div className="kiosk-session-top">
              <span>{visit.chargerId} · Connector 1</span>
              <strong>{visit.tariffPence}p/kWh agreed</strong>
            </div>
            {state === "selected" ? (
              <>
                <h2>Authorise your simulated payment</h2>
                <p>
                  A {money(visit.holdPence)} demo hold reserves this connector.
                  No card details are requested and no money is collected.
                </p>
                <button
                  className="kiosk-primary"
                  disabled={busy}
                  onClick={() =>
                    void run(() => action("authorise", { outcome: "approved" }))
                  }
                >
                  {busy ? "Authorising…" : "Authorise £20 demo hold"}
                </button>
                <details className="kiosk-test">
                  <summary>Payment test options</summary>
                  <button
                    className="kiosk-secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(() =>
                        action("authorise", { outcome: "declined" }),
                      )
                    }
                  >
                    Simulate payment decline
                  </button>
                </details>
              </>
            ) : state === "authorised" ? (
              <>
                <h2>Ready when you are</h2>
                <p>
                  Demo payment authorised. Confirm your vehicle is plugged in,
                  then request charging.
                </p>
                {lastCommand?.detail && (
                  <p className="kiosk-warning">{lastCommand.detail}</p>
                )}
                <button
                  className="kiosk-primary"
                  disabled={busy || !visit.online}
                  onClick={() => void run(() => action("start"))}
                >
                  {busy ? "Sending start request…" : "Start charging"}
                </button>
              </>
            ) : active ? (
              <>
                <h2>
                  {state === "starting"
                    ? "Waiting for the charger to start"
                    : state === "stopping"
                      ? "Waiting for the final meter reading"
                      : "Charging in progress"}
                </h2>
                {!visit.online && (
                  <p className="kiosk-warning">
                    Station disconnected. Charging may continue locally. Stop at
                    the vehicle if the kiosk cannot confirm your request.
                  </p>
                )}
                {locked && (
                  <p className="kiosk-warning">
                    {lastCommand?.detail} This command will not be resent
                    automatically.
                  </p>
                )}
                <div className="kiosk-meters">
                  <article>
                    <span>Energy delivered</span>
                    <strong>
                      {(visit.energyWh / 1000).toFixed(3)} <small>kWh</small>
                    </strong>
                  </article>
                  <article>
                    <span>Estimated cost</span>
                    <strong>{money(visit.estimatedPence)}</strong>
                  </article>
                  <article>
                    <span>Reported power</span>
                    <strong>
                      {visit.powerKw === null ? "—" : visit.powerKw.toFixed(2)}{" "}
                      <small>kW</small>
                    </strong>
                  </article>
                </div>
                <p>
                  Final cost uses the station’s confirmed stop reading and your
                  agreed tariff.
                </p>
                {lastCommand?.state === "rejected" && (
                  <p className="kiosk-warning">{lastCommand.detail}</p>
                )}
                {state === "charging" && (
                  <button
                    className="kiosk-stop"
                    disabled={busy || !visit.online}
                    onClick={() => void run(() => action("stop"))}
                  >
                    {busy ? "Sending stop request…" : "Stop charging"}
                  </button>
                )}
                {waiting && (
                  <p role="status">
                    {busy
                      ? "Sending your request…"
                      : "Awaiting station confirmation. An accepted request alone does not confirm energy delivery has started or stopped."}
                  </p>
                )}
              </>
            ) : state === "completed" ? (
              <>
                <div className="kiosk-complete">✓</div>
                <h2>Charging complete</h2>
                <p>
                  {visit.paymentState === "captured"
                    ? "Simulated payment settled. No real money was collected."
                    : "Payment requires review. No simulated money has been captured."}
                </p>
                <div className="kiosk-meters">
                  <article>
                    <span>Energy delivered</span>
                    <strong>
                      {(visit.energyWh / 1000).toFixed(3)} <small>kWh</small>
                    </strong>
                  </article>
                  <article>
                    <span>Final cost</span>
                    <strong>{money(visit.costPence ?? 0)}</strong>
                  </article>
                  <article>
                    <span>Unused hold released</span>
                    <strong>
                      {visit.capturedPence === null
                        ? "Review pending"
                        : money(visit.holdPence - visit.capturedPence)}
                    </strong>
                  </article>
                </div>
                <p className="kiosk-note">
                  Receipt marked SIMULATED PAYMENT; it is not a VAT invoice.
                  This screen clears automatically after 30 seconds.
                </p>
                <div className="kiosk-actions">
                  <button
                    className="kiosk-primary"
                    disabled={busy}
                    onClick={() => void run(download)}
                  >
                    Download receipt
                  </button>
                  <button
                    className="kiosk-secondary"
                    onClick={() => {
                      completed.current = Date.now();
                      activity.current = Date.now();
                      setCountdown(null);
                    }}
                  >
                    More time
                  </button>
                </div>
                <p className="kiosk-note">
                  Downloaded files remain in this device’s Downloads folder. Use
                  a managed kiosk policy to remove them between customers.
                </p>
              </>
            ) : (
              <>
                <h2>Authorisation ended</h2>
                <p>
                  The unused authorisation expired or was released. End this
                  visit and select a charger again.
                </p>
              </>
            )}
            <div className="kiosk-end">
              <button
                className="kiosk-secondary"
                disabled={busy}
                onClick={() => {
                  if (active) setLeaving(true);
                  else void reset().catch(() => {});
                }}
              >
                {active
                  ? "Leave kiosk / clear my controls"
                  : "Done / clear my session"}
              </button>
              <p>
                Clearing the kiosk removes customer controls. It does not stop
                an active or unconfirmed charge.
              </p>
            </div>
          </section>
        )}
        <footer className="kiosk-footer">
          No customer account or card details are stored on this screen.
          Controls clear after 90 seconds of inactivity. Electrical safety
          remains local to the charger.
        </footer>
      </main>
      {(countdown !== null || leaving) && (
        <div
          className="kiosk-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-title"
        >
          <section>
            <h2 id="privacy-title">
              {leaving ? "Clear this customer session?" : "Are you still here?"}
            </h2>
            <p>
              {leaving
                ? "This kiosk will forget your controls. An active charge continues; stop it at the vehicle."
                : `For your privacy, this screen clears in ${countdown} seconds. Active charging will not be stopped.`}
            </p>
            <button
              className="kiosk-primary"
              autoFocus
              onClick={() => {
                activity.current = Date.now();
                if (completed.current) completed.current = Date.now();
                setCountdown(null);
                setLeaving(false);
              }}
            >
              Keep my session open
            </button>
            <button
              className="kiosk-secondary"
              onClick={() => void reset().catch(() => {})}
            >
              Clear session now
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
