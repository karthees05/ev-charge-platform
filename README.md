# EV charge platform

Simulation-first foundation for the UK/EU AC charging platform described in [the development roadmap](EV-Charging-Platform-Development-Roadmap.md). The first implementation connects one virtual charger to a NestJS CSMS using OCPP 1.6J, stores sessions in PostgreSQL, consumes MQTT telemetry and completes a **simulated** paid charging transaction. A Next.js operator dashboard displays the results.

## Run locally

Requires Node.js 20.12+ (Node.js 22 LTS recommended), npm and Docker with Compose.

```sh
cp .env.example .env
npm ci
docker compose up -d --wait
npm run dev:backend
```

In a second terminal:

```sh
npm run dev:web
```

Open <http://localhost:3000>. In a third terminal:

```sh
npm run simulate
```

The simulator connects as `EVSE-001`, boots, reports availability, obtains a simulated £20 authorisation, starts a transaction, publishes OCPP meter readings and MQTT telemetry, and stops. It deliberately repeats the stop message to exercise replay protection. The accelerated session delivers **1.5 kWh at 45p/kWh**, with a rounded simulated settlement of **£0.68**. Run the simulator again for another session. Leave the backend running to retain its MQTT subscription.

```sh
curl http://127.0.0.1:3001/health
npm run typecheck
npm test
npm run build
```

Tests use PGlite (an embedded PostgreSQL engine), an in-process MQTT broker, ephemeral localhost ports, the actual HTTP/WebSocket server and the actual simulator. They do not require Docker, external credentials or physical hardware. Tests cover replay protection, authorisation, immutable tariff snapshots, meter validation, atomic rollback and settlement limits. A Docker/PostgreSQL smoke run is still required in an environment with Docker.

The backend and charger simulator use paired `module: Node16` / `moduleResolution: Node16` TypeScript settings, with an explicit `rootDir: src`. This uses modern Node package resolution and retains CommonJS output under their current package configuration; it does not change the project's Node.js runtime requirement above. The explicit source root keeps build entry points directly under `dist/` (for example, `dist/main.js` and `dist/station.js`), rather than `dist/src/`. The legacy `Node`/`node10` resolver is deprecated in newer TypeScript versions. See the [TypeScript module-resolution reference](https://www.typescriptlang.org/tsconfig/moduleResolution.html). Use the workspace TypeScript version in your editor to match command-line checks; these fixes do not suppress compiler diagnostics with `ignoreDeprecations`.

Stop infrastructure with `docker compose down`. Database data persists in a volume; `docker compose down -v` deletes that local data.

### Editor TypeScript diagnostics

The repository's `.vscode/settings.json` points VS Code-compatible editors to `node_modules/typescript/lib` and enables the prompt to use that workspace SDK. Open the repository root as the workspace and run `npm ci` before selecting it. The editor may still require an explicit selection; see [VS Code's TypeScript version guidance](https://code.visualstudio.com/docs/typescript/typescript-transpiling#_using-newer-typescript-versions).

If an editor still reports that `rootDir` is missing even though the saved backend/simulator config contains `"rootDir": "src"`:

1. Save or compare any unsaved editor buffer with the file on disk; avoid discarding local edits.
2. Open a `.ts` source file, run **TypeScript: Select TypeScript Version**, and select **Use Workspace Version**.
3. Run **TypeScript: Restart TS Server**. If the diagnostic remains, run **Developer: Reload Window** after saving your work.
4. Check the diagnostic's full file path and source in Problems. A second checkout, duplicate language extension or different compiler may report a different project. Compare with `npm run typecheck -w @ev/backend` and `npx tsc --showConfig -p backend/ocpp-gateway/tsconfig.json` before changing compiler options again.

Successful command-line checks verify the saved project configuration; they do not prove that an existing editor diagnostic has cleared.

## Structure

| Path                      | Implementation                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------ |
| `backend/ocpp-gateway`    | NestJS API, OCPP gateway, session and simulated payment domain, PostgreSQL persistence, MQTT ingestion |
| `frontend/admin-portal`   | Responsive Next.js operator dashboard; backend key stays on the server                                 |
| `simulators/ocpp-charger` | Scripted OCPP + MQTT charging lifecycle                                                                |
| `infrastructure/docker`   | Local broker configuration; root Compose starts PostgreSQL and Mosquitto                               |
| `docs/architecture`       | Boundaries, API contract and implementation decisions                                                  |
| `docs/requirements`       | Delivered scope and next milestones                                                                    |
| `.github/workflows`       | Type checks, integration tests and production builds                                                   |

The implementation is a modular backend foundation in one process. Firmware, hardware designs, Flutter, OCPI and live payments follow later; empty scaffolds for those workstreams have deliberately not been added.

## Required applications and technology status

The [original roadmap](EV-Charging-Platform-Development-Roadmap.md) remains the requirements baseline. Its §9 Flutter/Dart Android/iOS application is **required and not implemented**. Delivering responsive Next.js pages does not complete or replace that deliverable. The roadmap permits guest web first and Flutter in parallel or a later release; that sequencing does not remove Flutter from scope.

| Deliverable / technology              | Current status                                                           | Outstanding work                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Node.js / TypeScript / NestJS         | Implemented simulation backend                                           | Production integration, security, resilience and hardware validation in the tracker below                                          |
| Next.js / React web                   | Implemented operator dashboard, customer kiosk and live map              | Production identity, real payments and deployment validation                                                                       |
| Flutter / Dart Android and iOS app    | **Not implemented**                                                      | Required shared mobile codebase and the §9 driver journey; APP-01–APP-03                                                           |
| Android tablet / touchscreen kiosk    | Responsive browser UI implemented; physical deployment **not validated** | Decide browser versus Flutter kiosk packaging, supported devices, managed lockdown and peripherals; APP-04 and DEVICE-01–DEVICE-03 |
| Native installation and distribution  | **Not implemented**                                                      | Signed Android/iOS builds, installation/distribution and update procedures; APP-02                                                 |
| Device-level offline/restart recovery | **Not implemented**                                                      | Define safe offline behaviour and reconnect/recovery without duplicate starts or payments; APP-03 and KIOSK-01–KIOSK-03            |
| Go services                           | **Not implemented; conditional in roadmap §6**                           | Introduce only when measured throughput/scalability requirements justify them; no Go requirement is marked completed               |

Browser access on a phone, tablet or kiosk is not evidence of a native installation, hardware compatibility or production readiness. There is currently no implemented PWA installation/offline workflow either. No mobile or device deliverable should be checked off based solely on the web simulation passing its tests.

### Outstanding mobile and device application work

- [ ] **APP-01 · Required · Implement the Flutter/Dart driver app.** Deliver the roadmap §9 Android/iOS shared codebase: locate chargers, availability, QR scan, start/stop, live consumption, receipts and charging history. Reuse the existing backend through appropriate customer authentication and authorisation; keep native UI and platform integrations explicit.
- [ ] **APP-02 · Required · Package and distribute native applications.** Produce signed Android/iOS builds, define installation/distribution and update procedures, protect application credentials and verify permissions/lifecycle behaviour on supported physical phones/tablets. A browser URL does not satisfy this item.
- [ ] **APP-03 · Required · Verify native journeys and recovery.** Add Flutter integration_test/Patrol coverage as specified by roadmap §14. Test background/foreground, app termination, device reboot, network loss, secure session recovery, privacy, charging controls and real-provider payment/receipt outcomes. Web Playwright coverage does not substitute for native tests.
- [ ] **APP-04 · Device deployment · Confirm and implement kiosk packaging/integrations.** Choose browser-managed kiosk or a Flutter-based kiosk for the actual Android/tablet/touchscreen hardware, without dropping the separate required mobile app. Validate payment-terminal/card-reader SDKs, QR scanner/camera, receipt printer if selected, autostart, lockdown, remote updates and device management. Confirm support on the chosen hardware before deployment.

Keep requirement changes separate from implementation status: record gaps here, retain unchecked items until verified, and obtain an explicit scope decision before removing or replacing a roadmap deliverable. The [user flow index](<user flow/README.md>) distinguishes current web flows from outstanding native/device flows.

## Local interfaces

| Interface                   | Endpoint / credentials                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Dashboard                   | `http://localhost:3000`                                                                                           |
| Health (database readiness) | `GET http://127.0.0.1:3001/health`                                                                                |
| Operator snapshot           | `GET /api/overview`, `X-API-Key` from `.env`                                                                      |
| Simulated authorisation     | `POST /api/demo/authorisations`, `X-API-Key`, `Idempotency-Key`; JSON `{"chargerId":"EVSE-001","holdPence":2000}` |
| OCPP                        | `ws://127.0.0.1:3001/ocpp/EVSE-001`, subprotocol `ocpp1.6`, HTTP Basic `CHARGER_ID:DEVICE_PASSWORD`               |
| MQTT telemetry              | `mqtt://127.0.0.1:1883`, topic `evse/UK/EVSE-001/telemetry`, QoS 1                                                |

Copying `.env.example` sets development credentials. All host services bind to loopback. The dashboard has no user login and its server proxy exposes a read-only snapshot for local development. Mosquitto permits anonymous local clients. Keep this setup local; deployment requires the identity, TLS, tenant isolation and broker ACL work in the backlog.

## Scope and limits

This is a runnable protocol proof of concept, not a certified CSMS or public charging service. It supports a single provisioned charger with connector 1, RemoteStartTransaction / RemoteStopTransaction requests, and seven incoming OCPP actions: BootNotification, Heartbeat, StatusNotification, Authorize, StartTransaction, MeterValues and StopTransaction. Unsupported actions return CALLERROR. It is a validated subset, not full OCPP schema coverage or conformance certification. A charger is considered online when it has successfully called the CSMS within 180 seconds; dashboard freshness is five seconds. MQTT telemetry is diagnostics only and never creates sessions or bills energy.

Payments are database state transitions, with no payment provider, card collection, webhook processing, bank capture or fiscal receipt/VAT invoice generation. The kiosk can download explicitly simulated receipts. Tariffs use integer GBP pence/kWh; billable energy uses cumulative integer Wh. A stop exceeding the simulated hold is flagged `requires_review`, with no false capture. Offline reconciliation, additional remote operations and live-provider payment recovery remain future work. Electrical safety remains the responsibility of the local EVSE controller.

See [architecture and API](docs/architecture/implementation.md) and [the implementation backlog](docs/requirements/backlog.md).

## End-to-end BDD scenarios

The separate [e2e suite](e2e/README.md) contains executable Gherkin scenarios for charging, authorisation, metering, simulated payments, MQTT and dashboard recovery. Run `npm run test:e2e` for the full suite or `npm run test:e2e:headed -- --tags @demo` to watch the charging flow. HTML reports, screenshots and browser traces are saved under `e2e/artifacts/`. The harness uses isolated services and does not change your local preview data.

## User flow diagrams

See [User flow/README.md](<User flow/README.md>) for the standalone [target live flow](<User flow/real-time-flow.svg>), [current simulation flow](<User flow/simulation-flow.svg>), and a roadmap-to-component index. The diagrams distinguish implemented simulation behaviour from the planned physical charging, payment, roaming and production components.

## Customer touchscreen kiosk

For a Docker-free demo, run `npm run dev:preview` and `npm run dev:web`, then open [http://localhost:3000/kiosk](http://localhost:3000/kiosk). With the native database/broker stack, run the backend/web and connect `npm run simulate:interactive` instead. The kiosk supports charger selection, tariff consent, simulated payment, OCPP start/stop, charging progress, downloadable receipts and automatic privacy reset. See [the kiosk guide](docs/kiosk/README.md) for operation, tests, reset behaviour and live-payment/device deployment limits.

## Real kiosk and production readiness tracker

### Software we can progress while hardware is deferred

The [software delivery scope](docs/requirements/backlog.md#software-delivery-scope-while-hardware-is-deferred--30-december-2026) maps roadmap sections to ten open work packages: identity/access, session recovery, multi-site data, OCPP/MQTT resilience, payments, operator/guest web, required Flutter/Dart mobile, OCPI/roaming, reporting/monitoring, and deployment/testing. Development can use virtual chargers and local/mock services; selected-provider sandboxes and actual cloud/app distribution need credentials, accounts and product decisions. Physical/device integration remains unverified until exercised on the target equipment. No original requirement is removed or marked complete by deferring hardware.

Recommended dependency order: **identity and session recovery → multi-site/protocol resilience → payment/customer web and Flutter → roaming/operations/deployment acceptance**, with tests and documentation maintained throughout. These are planned work packages, not additional functionality already implemented.

The items below are **open work**, not delivered functionality. Use the stable IDs in issues and pull requests; check an item only after its acceptance criteria have been verified and link the evidence beside it. Assign an owner and target milestone when scheduling work. Items marked **P0** block a public kiosk pilot; **P1** items need an explicit scope decision before rollout.

### Session recovery and simulation gaps

The interactive simulator currently charges indefinitely until a confirmed stop. A 90-second kiosk inactivity reset clears customer controls, while charging continues; the connector stays unavailable to other customers. The £20 simulated authorisation is not an automatic energy or time limit. An abandoned session currently needs manual recovery. Restarting `npm run dev:preview` clears its entire in-memory database, including sessions, payments and receipts; this is a development reset, not a production recovery procedure. Restarting only the browser or station does not reconcile an unfinished backend session.

- [ ] **KIOSK-01 · P0 · Recover an active customer session.** Provide a secure way for the same customer to regain status and stop controls after inactivity, refresh, browser closure or device restart. Choose an account, private QR/link, payment-terminal identity or another authenticated mechanism; never expose the previous customer's controls to the next visitor. Test expired, lost and reused recovery credentials.
- [ ] **KIOSK-02 · P0 · Operator recovery and reconciliation.** Add authenticated, audited tools to inspect an abandoned transaction, request a real stop and reconcile late station events. Keep the connector unavailable while the outcome is unknown. Demonstrate recovery without deleting history, fabricating a completed session or charging twice.
- [ ] **KIOSK-03 · P0 · Recover uncertain commands.** Resolve accepted starts without a subsequent transaction, lost stop confirmations, late replies, reconnects and backend restarts. Persist command intent and outcomes; prevent duplicate starts and do not report success until station events confirm it.
- [ ] **KIOSK-04 · P1 · Bounded simulation controls.** Add a configurable demo duration/energy limit and an explicitly simulation-only stop/reset control. The simulator must send a normal `StopTransaction`, produce the final simulated receipt and return the connector to Available. Keep demo resets out of production operation.
- [ ] **KIOSK-05 · P0 · Define charging limits and completion behaviour.** Agree how vehicle completion, customer stop, payment limits and any maximum duration affect a session. Distinguish stopped charging from a connector still occupied by a plugged-in vehicle. Verify safe local stopping and support when cloud controls are unavailable.

### Real payments, prices and receipts

- [ ] **PAY-01 · P0 · Integrate a real payment provider and unattended terminal/checkout.** Replace demo approval/decline with provider authorisation, secure provider credentials and verified payment outcomes. Select a device-compatible flow and confirm applicable payment/security obligations with the provider. No raw card details should pass through kiosk application storage or logs.
- [ ] **PAY-02 · P0 · Complete the money lifecycle.** Implement signed webhooks, idempotent capture/release, refunds, retries and settlement reconciliation. Cover declined/abandoned payments, charging that never starts, provider outages, duplicate/out-of-order events and insufficient authorisation. Define how outstanding balances and `requires_review` cases are resolved.
- [ ] **PAY-03 · P0 · Publish production tariff and billing rules.** Validate meter-based pricing, rounding, taxes, tariff snapshots and any connection, parking or idle fees. Show all applicable charges before consent and distinguish estimated cost from final settlement. Replace the fixed demo tariff/hold with configured rules.
- [ ] **PAY-04 · P0 · Deliver real receipts and invoice handling.** Generate provider-backed receipts with the required business/tax information, payment references and final settlement state. Provide private retrieval after the kiosk resets, including delayed receipts, refunds and disputes. Current downloads are simulation receipts, not fiscal invoices.

### Physical charger, backend and infrastructure

- [ ] **EVSE-01 · P0 · Validate on target charger hardware.** Test the actual OCPP implementation, connector locking/unlocking, start/stop, metering and status changes with real vehicles. Cover unplugging, vehicle completion, power loss, local stop and fault states. Confirm local electrical safety operates independently of the kiosk/cloud.
- [ ] **EVSE-02 · P0 · Handle offline sessions and reconnects.** Reconcile persisted transactions after charger/backend restart or network loss, including delayed/duplicate messages, meter resets and clock skew. Never free a connector solely because a heartbeat or kiosk visit expired.
- [ ] **EVSE-03 · P1 · Expand charger and connector support.** Replace the single `EVSE-001`/connector 1 configuration with provisioned stations, independent connector states and supported connector/power types. Add OCPP actions and conformance testing required by the chosen hardware; the current gateway is a subset.
- [ ] **OPS-01 · P0 · Protect operator and device access.** Add operator login, roles, tenant isolation, audited support actions and device credential provisioning/rotation/revocation. The current operator dashboard has no production user login; prevent kiosk visitors from reaching operator screens or APIs.
- [ ] **OPS-02 · P0 · Secure deployed transport and configuration.** Deploy HTTPS/WSS, trusted proxy/origin configuration, protected secrets and authenticated MQTT with topic ACLs. Remove development credentials and anonymous broker access; test expired/revoked device credentials.
- [ ] **OPS-03 · P0 · Prove durable storage and recovery.** Validate native PostgreSQL migrations, persistence, transaction concurrency, backups and restore. Replace ephemeral preview storage and demonstrate service restarts without losing session ownership, payment state or command outcomes.
- [ ] **OPS-04 · P0 · Add operational monitoring and incident procedures.** Alert on stuck sessions, offline chargers, payment failures and command timeouts. Provide health monitoring, privacy-aware logs, support contact/charger ID display and an audited incident runbook.
- [ ] **OPS-05 · P1 · Validate rollout scale and availability.** Exercise expected connection counts, slow clients, reconnect storms, queue limits and dependency outages. Add a multi-instance command dispatcher/outbox and ownership strategy before running multiple gateway instances.

### Android/tablet kiosk and customer experience

- [ ] **DEVICE-01 · P0 · Provision the actual kiosk device.** Choose supported Android/browser/terminal models; configure managed kiosk mode, allowed URLs, application auto-start, screen/power behaviour, network recovery, remote updates and device monitoring. Test unattended boot and restart recovery on site.
- [ ] **DEVICE-02 · P0 · Enforce privacy beyond the web page.** Verify inactivity/completion reset, history/back navigation and cross-tab isolation on the target device. Restrict OS task switching and configure cleanup or prevention of downloaded receipts, browser history, screenshots and printer spools. Web session reset cannot delete operating-system downloads.
- [ ] **DEVICE-03 · P0 · Validate accessibility and recovery messaging.** Test touch targets, screen sizes, keyboard/screen-reader use, contrast, understandable pricing, progress and error messages. Explain how to recover/stop an active charge after leaving the screen and how to contact support; never leave a customer facing only a disabled connector.
- [ ] **DEVICE-04 · P1 · Complete guest/mobile capabilities.** Track QR-based guest checkout, personal-phone handoff, charging history, notifications and multilingual UI separately. The required Flutter/Dart mobile app is explicitly tracked in APP-01–APP-03 above; the existing Next.js touchscreen does not deliver that native app or roaming integration.

### Release evidence

- [ ] **QA-01 · P0 · Verify production integrations end to end.** Extend BDD coverage to session recovery, real provider test environments, physical EVSE, target kiosk hardware, native PostgreSQL and secured MQTT. Exercise happy paths plus power/network loss, late events, privacy resets, payment reconciliation and support recovery. Existing simulation tests do not prove hardware, payment or production readiness.
- [ ] **QA-02 · P0 · Record pilot acceptance and operational sign-off.** Link test results, resolved issues, device configuration, recovery drills and the approved support/deployment procedure here before enabling public charging. Track applicable accessibility, privacy, payment, metering and electrical requirements with the responsible specialists.

Related detail: [kiosk operation and limitations](docs/kiosk/README.md), [implementation backlog](docs/requirements/backlog.md), [future BDD coverage](e2e/coverage-gaps.md) and [development roadmap](EV-Charging-Platform-Development-Roadmap.md). Live charger selection, tariff consent, basic remote start/stop, simulated receipts and browser privacy reset already exist; the checklist tracks the production gaps around them.

## Live charging map

Open **[http://localhost:3000/map](http://localhost:3000/map)**, or choose **Live map** in the dashboard. The interactive map supports pan/zoom, station search, status filters, selectable markers, station details and live active-session energy. It refreshes from this platform every five seconds. An interrupted update marks retained data as unconfirmed; stale station heartbeats show Offline. The station list remains usable if background tiles cannot load.

The current preview has one actual virtual station, `EVSE-001`, seeded at a **clearly labelled illustrative London location**. It does not represent a real public charger. Additional provisioned stations appear once their location is configured in `charger_locations`; stations with no coordinates are counted as unmapped. The map does not import Zapmap's chargers or customer sessions. Its read-only `/api/map` feed excludes customer identities, payment references, session IDs and control credentials.

The basemap uses Leaflet and attributed OpenStreetMap tiles. See [map configuration, data and tests](docs/map/README.md).

- [ ] **MAP-01 · P0 · Configure verified real station locations.** Replace illustrative coordinates and demo labels with verified site information; provide authenticated location provisioning and validate missing/invalid coordinates before publishing stations.
- [ ] **MAP-02 · P0 · Choose production map hosting.** Configure an approved tile provider, its required attribution, usage terms, privacy disclosures and capacity/SLA for the deployment. The default OpenStreetMap community tile service is for light development use here; no offline downloads or prefetching are implemented.
- [ ] **MAP-03 · P1 · Expand discovery capabilities.** Track multi-connector site grouping, marker clustering, viewport pagination, connector/power/accessibility filters, geolocation, route planning and optional licensed external-network/OCPI data. Current status data comes only from our platform.
