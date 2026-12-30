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

## Software delivery scope while hardware is deferred — 30 December 2026

This section maps what can be developed against simulators, local services and provider sandboxes. It does not remove hardware or other requirements from the [original roadmap](../../EV-Charging-Platform-Development-Roadmap.md), change its priorities, or mark planned work as delivered. The current implementation is a simulation foundation, web kiosk and map; the work packages below remain open. The original schedule is not a commitment for this expanded software scope.

| Work package / roadmap reference                                         | What we can develop without a physical charger                                                                                                                                                                                                                            | Current gap / external acceptance dependency                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SW-01 · Identity and customer/operator management · §§6, 10, 12**      | Identity-provider integration, customer/operator accounts, organisation/site permissions, RFID token records, audit history and tenant isolation tests                                                                                                                    | Current dashboard has no production login. Choose identity configuration; real RFID reader compatibility needs hardware. Links: OPS-01.                                                                                                                                                                                                                                      |
| **SW-02 · Session recovery and command operations · §§6–7, 11, 14**      | Authenticated customer recovery, operator recovery tools, durable command intent, timeout/late-event handling, duplicate prevention, restart reconciliation and bounded simulator sessions                                                                                | Basic remote start/stop exists; recovery after privacy reset is missing. Physical stopping, unlock and safety outcomes require actual EVSE validation. Links: KIOSK-01–KIOSK-05, EVSE-02.                                                                                                                                                                                    |
| **SW-03 · Multi-site data and location management · §§6, 10, 12**        | Organisations, sites, independent chargers/connectors, provisioning/configuration APIs and UI, versioned migrations, tariff management and geospatial search using PostGIS where required                                                                                 | Current charger authentication/session model is single-station, connector 1. Map coordinates are illustrative. Verified site data must be supplied. Links: EVSE-03, MAP-01, MAP-03.                                                                                                                                                                                          |
| **SW-04 · OCPP, MQTT and simulated device management · §§2, 5–8**        | Expanded protocol schemas, simulated Reset/ChangeConfiguration/UpdateFirmware/SetChargingProfile/GetDiagnostics/UnlockConnector, offline transaction replay, device credentials, TLS, broker ACLs, QoS/LWT/retained-message policies and diagnostics/fault events         | Nine basic incoming/outgoing OCPP actions are supported, not a complete certified implementation. Assess existing CSMS options before major protocol expansion; OCPP 2.0.1 is a separate roadmap workstream. Firmware delivery/configuration can be exercised with a simulator, but physical effects and interoperability remain unverified. Links: OPS-02, EVSE-02–EVSE-03. |
| **SW-05 · Payments, billing and reconciliation · §§6, 11–12**            | Provider adapter, test-mode checkout/authorisation, signed webhook verification, capture/release/refund idempotency, failed-charge recovery, reconciliation ledger/jobs, tariff calculations and receipt/history APIs                                                     | All current payments/receipts are simulated. A named provider and sandbox credentials are needed for real sandbox evidence; business onboarding, live settlement, tax/business details and terminal hardware remain separate dependencies. Links: PAY-01–PAY-04.                                                                                                             |
| **SW-06 · Next.js operator and guest workflows · §§9–11**                | Authenticated station/site administration, tariff editing, diagnostics, payment reconciliation, transaction exports, audit screens, customer history, accessible guest QR/handoff and session recovery interfaces                                                         | Current overview, kiosk and map are partial delivery. Full operation on an unattended kiosk still needs device management and field tests. Links: OPS-01, DEVICE-01–DEVICE-04.                                                                                                                                                                                               |
| **SW-07 · Required Flutter/Dart Android/iOS app · §§9, 14**              | Shared app code, charger discovery, QR scan, authentication, session ownership/recovery, start/stop, live consumption, receipts/history and integration tests against the same backend                                                                                    | No Flutter app currently exists. Development/emulator testing requires Flutter and platform toolchains. Signed iOS distribution requires appropriate Apple tooling/accounts; physical phone/tablet and peripheral acceptance remains pending. Links: APP-01–APP-04.                                                                                                          |
| **SW-08 · OCPI, roaming and public data · §§2–3, 6**                     | Partner credential/configuration flow, locations/EVSE/connectors/tariffs, token authorisation, sessions/CDRs, publication/retry/reconciliation and partner-contract tests with a mock peer                                                                                | No OCPI integration exists. Confirm the target interface/profile and partner requirements; actual roaming needs authorised partner access, agreements and interoperability tests. Mock-peer tests are not live roaming evidence.                                                                                                                                             |
| **SW-09 · Monitoring and commercial reporting · §§6, 8, 10, 14**         | Structured logs, metrics, dashboards, fault/stuck-session alerts, uptime/freshness calculations, energy/revenue/utilisation reports, exports and site-owner settlement reporting                                                                                          | Current dashboard totals cover only the latest 100 sessions. Business settlement rules, deployment alert destinations and staffed support operations must be defined. Links: OPS-04–OPS-05.                                                                                                                                                                                  |
| **SW-10 · Persistence, deployment and automated assurance · §§6, 12–14** | Native PostgreSQL/broker integration tests, migration/backup/restore workflows, containers, Ubuntu deployment configuration, Terraform for the selected cloud, CI/CD, API contracts, mobile/web tests, load/security/network-failure tests and software recovery runbooks | Local tests and CI are partial delivery. Select AWS/Azure and deployment environments; actual resources require accounts, credentials, budget and deployment authorisation. Operational acceptance and hardware-in-the-loop/real-EV evidence remain separate. Links: OPS-02–OPS-05, QA-01–QA-02.                                                                             |

### Dependency order and acceptance

Use the work-package IDs above when scheduling issues; each package is larger than a single change. Existing README acceptance criteria remain applicable.

- [ ] **Phase A — trusted operations and recoverable sessions:** SW-01 and SW-02; establish authenticated ownership, audit and recovery before adding privileged operator/device actions. Acceptance includes recovery of an abandoned simulated charge without wiping data, taking over another customer's session or duplicating a command/payment.
- [ ] **Phase B — station model and protocol resilience:** SW-03 and SW-04; retain immutable tariff/session records during migration, test independent simulated connectors and exercise restart/offline/late-message behaviour. Compare protocol extension with the roadmap's existing-CSMS evaluation before choosing the implementation approach.
- [ ] **Phase C — customer software and money lifecycle:** SW-05, SW-06 and SW-07, reusing the authenticated APIs. Flutter remains required, not replaced by web. Provider-independent components can progress before credentials exist; label provider mocks, sandbox runs and live outcomes distinctly.
- [ ] **Phase D — interoperable and operable software release:** SW-08, SW-09 and SW-10; implement local/mock-peer integrations first and validate selected external services when access exists. CI, regression tests, documentation and deployment configuration should evolve throughout all phases, not wait until this phase.

For every implementation change: update the root README status/checklist, relevant user flow documentation and affected SVGs/generator when their depicted behaviour changes; preserve the original requirements; add appropriate automated tests; distinguish implemented code, simulator evidence, provider-sandbox evidence and real-device evidence. Do not check off a package merely because a folder, interface stub or mock exists.

### What remains hardware-dependent or operational

Hardware being deferred does **not** mean the embedded/software roadmap disappears. RAPI/Modbus adapters, firmware interfaces, configuration schemas, offline logic and OTA orchestration can be designed and partly tested with simulated inputs. Target-specific firmware builds require a chosen board/controller/toolchain; signed-image verification, watchdog recovery, physical metering, electrical protections, power control, unlock, rollback and peripheral behaviour cannot be accepted as working on a device from host simulation alone. ISO 15118/Plug & Charge remains future scope as in the roadmap, with vehicle/EVSE and certificate-ecosystem dependencies.

Hardware procurement/installation, electrical engineering and laboratory/certification work remain deferred. Real EV charging tests, payment-terminal certification/compatibility, managed Android lockdown, printer/scanner/reader validation and site network/power recovery need the selected equipment. Commercial onboarding, roaming agreements, app distribution accounts, a staffed support service and specialist compliance review are external or operational dependencies even though they are not hardware development. Build supporting software and evidence where possible; do not claim public-service readiness from simulated results.

## Customer kiosk extension — 26 December 2026

Implemented `/kiosk`: connector selection, explicit tariff agreement, simulated authorisation/decline, correlated remote start/stop, station-confirmed progress/completion, private simulated receipts and automatic visit reset. Added the interactive virtual station and customer ownership/command tables. Live payments, physical terminal integration, managed-device hardening and authenticated recovery after a reset remain separate deployment requirements. See [the kiosk guide](../kiosk/README.md).
