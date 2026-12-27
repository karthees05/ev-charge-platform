# BDD end-to-end tests

Executable Gherkin scenarios run through Cucumber and exercise the actual NestJS HTTP API, OCPP WebSocket, MQTT broker and Next.js dashboard. The suite currently expands to **158 scenarios: 117 service/protocol scenarios and 41 browser scenarios**. Assertions check both observable responses and persistent business outcomes, including the absence of unintended sessions or captures after rejected requests.

## Run and watch

From the repository root:

```sh
npm ci
# On Linux / supported macOS versions, install the test browser once:
npx playwright install chromium
npm run test:e2e
```

On macOS, the harness automatically uses Google Chrome when it is installed at the standard application path. This also supports this project's local Mac, where Playwright's current bundled Chromium download is unavailable for the OS version. On other systems the default is bundled Chromium. To select a locally installed browser explicitly:

```sh
E2E_BROWSER_CHANNEL=chrome npm run test:e2e
```

Watch the happy-path charging flow in a visible browser:

```sh
npm run test:e2e:headed -- --tags @demo
```

Watch all browser scenarios, including faults and recovery:

```sh
npm run test:e2e:headed
```

Headed mode pauses briefly between steps. The operator dashboard remains read-only. The customer kiosk at `/kiosk` now supplies actual selection, authorisation, start/stop and receipt controls, exercised by `features/06-customer-kiosk.feature` using an interactive virtual station. Watch only that journey with `npm run test:e2e:headed -- --tags "@kiosk and @demo"`.

Other useful commands:

```sh
# No browser or frontend build needed:
npm run test:e2e:api

# List and validate all Gherkin scenarios without starting services:
npm run test:e2e:list

# Run selected cases (Cucumber tag expressions):
npm run test:e2e -- --tags '@negative or @error'
npm run test:e2e -- --tags @recovery

# Reuse existing E2E builds after a test-only edit:
npm run test:e2e -- --skip-build --tags @ui

# Inspect a browser recording after a run:
npx playwright show-trace e2e/artifacts/traces/<scenario>.zip
```

`--skip-build` requires a previous E2E build. Rerun without it whenever application source changes. Run only one E2E command at a time: report files and the isolated build folder are shared by runs.

## Reports

Each run replaces the HTML and JSON reports for its profile (the full suite uses `cucumber`, API-only uses `cucumber-api`, and headed runs use `cucumber-headed`). Listing scenarios does not overwrite reports:

- `artifacts/reports/cucumber.html`: features, examples, pass/fail status, step-by-step browser screenshots and OCPP request/response attachments.
- `artifacts/reports/cucumber.json`: machine-readable results.
- `artifacts/screenshots/`: final screenshot for each browser scenario.
- `artifacts/traces/`: Playwright browser action/network/DOM traces for each browser scenario. Cucumber assertions appear in the HTML report; library-level browser traces do not include Cucumber assertion internals.

Open the HTML file directly in a browser. Screenshots and traces from earlier runs remain until you remove `e2e/artifacts`; individual filenames include a unique suffix. Generated reports, traces and runtime copies are ignored by Git.

## Coverage

| Feature file                               | Happy paths                                                                       | Negative/error/recovery paths                                                                                                                                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/01-connectivity.feature`         | Boot, heartbeat, connector/station status                                         | Invalid credentials, unknown station, incompatible protocol, duplicate connection, invalid/binary/oversized frames, unsupported actions, malformed payloads, reconnect                                                     |
| `features/02-authorisation.feature`        | Available/preparing authorisation, valid token, request replay                    | Missing/invalid API keys, malformed JSON/input/keys, unknown/stale/unavailable station, simultaneous reservations, changed replay input, expired/unknown token, release expired unused hold                                |
| `features/03-charging.feature`             | Wh/kWh metering, zero energy, rounding, settlement, tariff snapshot, safe replays | Duplicate/changed starts and stops, invalid ownership/transaction/readings, atomic meter rollback, post-stop readings, hold overrun, faults, active-hold expiry, reconnect, backend restart, injected DB failure and retry |
| `features/04-telemetry-and-errors.feature` | Telemetry ingestion and diagnostics/billing separation                            | Invalid/misaddressed/oversized payloads, duplicate telemetry, database health failure and recovery, token exclusion                                                                                                        |
| `features/05-dashboard.feature`            | Empty network, live charging, completion/revenue, mobile layout                   | Review-required settlement, stale heartbeat/telemetry, initial outage, retained snapshot, automatic recovery, proxy allowlist and credential exclusion                                                                     |

Tags include `@happy`, `@negative`, `@error`, `@recovery`, `@idempotency`, `@concurrency`, `@fault-injection`, `@protocol`, `@api`, `@sessions`, `@mqtt`, `@ui`, `@mobile` and `@demo`. Untagged scenarios are never silently skipped or marked pending.

## Isolation and fixtures

The harness starts its own in-memory PGlite PostgreSQL engine, real Aedes MQTT broker and NestJS server on ephemeral loopback ports. Browser runs build a copy of the dashboard into `.runtime/admin`, then start a production Next.js server on another ephemeral port. Your running dashboard on port 3000, `.env`, Docker volumes and preview sessions are not used or modified.

Every scenario resets only the harness database and gets its own World, station socket and browser context. Service mutations go through HTTP/OCPP/MQTT rather than directly invoking platform business methods. Controlled fixture SQL sets expiry timestamps, stale heartbeats or tariff changes because those administrative/time controls are not public APIs. `@fault-injection` introduces a one-shot failure at the database adapter boundary; normal business operations still use the real PostgreSQL engine. The outage scenarios stop and restart the actual test backend rather than fabricating successful business responses.

The suite is intentionally serial. PGlite serialises transactions internally, so the simultaneous-request test demonstrates the HTTP allocation outcome with this engine; it does not prove native PostgreSQL row-lock behaviour or production load capacity. Eventual assertions poll for real state, and browser checks allow the application's five-second refresh interval. Only headed demo pacing adds deliberate pauses.

## Limits

This is broad coverage of the implemented pilot subset, not a claim that every possible failure is tested. It uses one virtual station/connector, simulated payments, local plaintext transports and Chromium/Chrome. It does not establish OCPP certification, regulatory compliance, physical safety, native PostgreSQL behaviour, real payment settlement, Safari/Firefox compatibility or hardware resilience. The remaining product scenarios are recorded in [coverage-gaps.md](coverage-gaps.md) and must be implemented alongside the corresponding features.

The kiosk feature adds 18 browser scenarios covering the complete touchscreen journey, customer isolation, idle/reset privacy, receipt data and command failure/retry. See [the customer kiosk guide](../docs/kiosk/README.md).

## Live charging map

`features/07-live-map.feature` adds 13 browser scenarios for `/map`: marker selection, session start/meter/stop/finishing transitions, search and status filters, reservation, faults, offline sessions, API outage/recovery, map-tile failure, missing locations, mobile layout and public-feed privacy. Run `npm run test:e2e -- --tags @map`. External tile requests are stubbed; platform data uses actual local services.
