# Implementation status and next milestones

The first implementation assumes one simulated UK AC station, one connector, OCPP 1.6J, GBP energy-only pricing and local development. These are reversible implementation defaults, not confirmed commercial or compliance decisions.

The live map at `/map` now displays provisioned stations with configured coordinates, current status and private-data-free active-session summaries. Search, status filters, marker selection, polling, outage recovery and mobile layout are implemented. The pilot location is illustrative. Verified locations, production tile hosting and expanded discovery are tracked as MAP-01–MAP-03 in the root README; see [map documentation](../map/README.md).

## Milestone 1 — simulated charging foundation

- [x] npm workspaces, TypeScript and CI workflow.
- [x] Local PostgreSQL and Mosquitto Compose configuration.
- [x] NestJS HTTP API with an operator development key.
- [x] Authenticated station WebSocket and OCPP 1.6J negotiation.
- [x] BootNotification, Heartbeat, StatusNotification and Authorize.
- [x] StartTransaction, cumulative MeterValues and StopTransaction.
- [x] Persistent replay protection and atomic transaction recording.
- [x] Tariff snapshot and integer money calculations.
- [x] Simulated authorisation and settlement with hold checks.
- [x] MQTT diagnostics ingestion with payload validation.
- [x] Executable charger simulator and responsive operator dashboard.
- [x] Automated HTTP, WebSocket, MQTT and database integration tests.
- [ ] Smoke-test Docker Compose with native PostgreSQL and Mosquitto.
- [ ] Evaluate existing CSMS software and validate against official OCPP schemas/test tooling.

## Milestone 2 — device and session operations

- Multi-site, multi-connector and organisation models; versioned migrations.
- Device onboarding, per-device secrets/certificates, WSS/TLS and MQTT ACLs.
- Operator identity, RBAC, tenant boundaries and audit trails.
- RemoteStartTransaction and RemoteStopTransaction with durable correlation, timeouts and recovery.
- Offline policy, transaction reconciliation, reconnect and reboot tests.
- Device faults, session recovery, stale availability and an operational event history.
- API contracts, database concurrency tests against native PostgreSQL and browser automation.

## Milestone 3 — guest charging and payment sandbox

- Responsive guest charger selection and tariff agreement without mandatory registration.
- Select a hosted payment/terminal provider and use its sandbox.
- Provider authorisation, signed webhooks, idempotent processing and outbox reconciliation.
- Charge failure/release paths, receipts, refunds and reconciliation operations.
- OCPI implementation or partner integration assessment and public data freshness.

## Milestone 4 — hardware integration and controlled pilot

- Choose compliant AC hardware and review firmware licensing.
- Integrate the selected OpenEVSE/ESP32 stack without changing local safety boundaries.
- Offline storage, signed OTA and rollback validation with qualified embedded engineers.
- Hardware-in-the-loop, network failure, load, security and real-EV testing.
- Country-specific regulatory review, electrical assessment and operational support readiness.
- Infrastructure-as-code, observability, backups and restore drills.
- Flutter delivery after the guest web flow is established.

## Product decisions still needed

Confirm AC power rating, hardware reuse strategy, pilot size, UK/EU launch countries, budget/team, operating business model, cloud preference and the intended four-month deliverable. Hardware certification, live payment onboarding and roaming agreements remain external workstreams. The existing roadmap's 16-week plan is not a software-only delivery guarantee.

## Customer kiosk extension — 26 December 2026

Implemented `/kiosk`: connector selection, explicit tariff agreement, simulated authorisation/decline, correlated remote start/stop, station-confirmed progress/completion, private simulated receipts and automatic visit reset. Added the interactive virtual station and customer ownership/command tables. Live payments, physical terminal integration, managed-device hardening and authenticated recovery after a reset remain separate deployment requirements. See [the kiosk guide](../kiosk/README.md).
