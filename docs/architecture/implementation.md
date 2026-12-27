# First milestone architecture

The supplied roadmap remains the source of product intent. This first slice follows its AC-first, OCPP 1.6J, simulation-first recommendation. Commercial choices in section 19 remain unanswered and are not treated as approved commitments.

```mermaid
flowchart LR
  SIM[Virtual AC charge point] -->|OCPP 1.6J / WebSocket| API[NestJS CSMS]
  SIM -->|MQTT QoS 1| BROKER[Mosquitto]
  BROKER -->|Validated diagnostics| API
  API --> DB[(PostgreSQL)]
  WEB[Next.js operator console] -->|Server-side API key| API
  SIM -->|HTTP / simulated authorisation| API
```

## Responsibilities

`Platform` owns session, tariff and simulated settlement rules. The NestJS controller validates HTTP input and checks the operator API key. The WebSocket adapter authenticates the one provisioned station, requires the `ocpp1.6` subprotocol, validates CALL framing and serialises messages per connection. MQTT diagnostics are stored separately and cannot authorise charging, alter meter readings or settle payments. The Next.js route proxy permits only the read-only overview endpoint and never sends the operator key to the browser.

PostgreSQL schema creation runs transactionally on startup and is repeatable. Subsequent schema changes need versioned migrations; `CREATE TABLE IF NOT EXISTS` does not upgrade existing tables. One seeded tariff (`pilot-ac`, GBP 45p/kWh) and one configured station are created. The prototype models one connector per station. No electrical switching commands are implemented.

## Transaction integrity

A row lock on the station serialises authorisation and charging mutations. Partial unique indexes independently enforce one active session per connector and one outstanding simulated authorisation per station. Idempotency keys reserve a payment authorisation; reusing a key with different input is rejected. Unused authorisations expire after 15 minutes and are released lazily on the next authorisation attempt. Authorisations attached to active sessions remain reserved until the session stops.

Every successful OCPP CALL stores its original request and response in the same SQL transaction as its state changes. Retries using the same message ID and equivalent JSON replay the stored result even after a backend restart. A reused message ID with a different request returns `ProtocolError`. Failed calls roll back and are not cached, so transient failures can be retried. New message IDs do not permit a second use of a consumed authorisation. Repeated StopTransaction calls with an identical final meter and timestamp are harmless; conflicting final values are rejected.

Tariff and currency are snapshotted on authorisation and copied into the session. Amounts use integer pence and final calculations use BigInt arithmetic with half-up rounding. MeterValues accepts one total cumulative `Energy.Active.Import.Register` reading per timestamp in Wh or kWh, resolving to integer Wh. Phase-specific, signed, unsupported-unit, backwards and conflicting readings are rejected. Batch failures roll back the whole call. The final cumulative meter must be at least the last accepted reading, with a timestamp no earlier than the last reading. These are integrity checks, not meter certification or verification against a physical device.

Simulated settlement is atomic with session completion. The recorded hold is never silently exceeded; excess cost moves the simulated payment to `requires_review`. No real provider is called. A future provider integration needs an outbox, signed webhooks, durable retries and reconciliation rather than calling a network payment API inside a database transaction.

## API contract

- `GET /health`: verifies database reachability; HTTP 200 with `{"status":"ok","mode":"simulation"}`. Does not claim broker readiness or charging availability.
- `GET /api/overview`: requires `X-API-Key`; returns `mode`, chargers, the latest 100 sessions and tariffs. Session payment tokens are excluded. Dashboard totals explicitly cover the latest 100 sessions, not all-time reporting.
- `POST /api/demo/authorisations`: requires `X-API-Key` and `Idempotency-Key` (1–100 characters). Body: `{"chargerId":"EVSE-001","holdPence":2000}`. `holdPence` must be an integer from 1 to 100000. Returns the simulated authorisation, including the single-use OCPP `id_tag`. Invalid input is HTTP 400; unavailable charger or conflicting authorisation is HTTP 409.
- `WS /ocpp/EVSE-001`: HTTP Basic station credential plus `ocpp1.6`. Unknown identity, invalid credentials or protocol returns 401. A duplicate live connection returns 409. Maximum frame is 64 KiB; malformed framing closes the connection. The server handles station-originated CALLs and correlated responses to kiosk remote start/stop commands.

OCPP actions currently accepted are BootNotification, Heartbeat, StatusNotification, Authorize, StartTransaction, MeterValues and StopTransaction. The payload checks intentionally implement a limited pilot subset. Full JSON-schema validation, offline transaction reconciliation, version negotiation and remote command correlation are not implemented.

## Development boundaries

All listeners are local. WebSocket and MQTT use plaintext in this loopback environment. Production requires WSS/TLS, per-device credentials or certificates, device provisioning, broker authentication/ACLs, operator identity and RBAC, tenant isolation and audited administrative actions. The Next.js dashboard is unauthenticated and suitable only for this local environment. MQTT messages without valid configured station identity and the expected payload shape are ignored, but topic identity alone is not a production authentication boundary.

The backend records last successful OCPP activity. Online status expires after 180 seconds; socket disconnection does not instantly change it. Telemetry power is displayed only while its receive timestamp is less than 30 seconds old. The simulator disconnects when its accelerated lifecycle finishes. Event log retention, stale availability semantics and operational monitoring need a production policy.

## Open-source evaluation

The roadmap calls for a two-week evaluation of existing CSMS options. This small adapter provides a runnable integration harness and does not settle the buy/reuse/build decision. Evaluate SteVe for the initial OCPP 1.6J path and CitrineOS for required OCPP 2.0.1 support against interoperability, licensing, operational requirements and replacement cost before extending this gateway into a full CSMS. No third-party firmware is copied into this repository.

## Customer kiosk extension

The original first-milestone description above is extended by the customer flow at `/kiosk`, the `Kiosk` visit/payment service, the correlated `CommandGateway`, and an interactive station simulator. The backend now accepts matching CALLRESULT/CALLERROR replies for its outgoing RemoteStartTransaction/RemoteStopTransaction commands; unsolicited response frames remain invalid. `kiosk_visits` and `kiosk_commands` supplement the original schema. See [customer kiosk architecture and privacy](../kiosk/README.md) for current behaviour.

## Live map extension

`/map` uses a browser-only Leaflet map and the same-origin `/api/map` proxy. The backend's key-protected map endpoint joins `charger_locations`, station status, unused reservations and all open transactions into a read-only catalogue. It never forwards session/payment identifiers or customer controls. Five-second polling, explicit unconfirmed snapshots and independent heartbeat/meter/telemetry timestamps distinguish data freshness from physical charging state. The additive location table seeds one labelled demo location without overwriting existing metadata. See [map data and deployment](../map/README.md).
