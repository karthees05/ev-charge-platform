# Customer charging kiosk

The customer touchscreen is available at **`/kiosk`** in the existing Next.js application. `/` remains the operator dashboard. The kiosk implements charger selection, explicit tariff agreement, simulated payment authorisation, remote start/stop requests, live progress, a downloadable final receipt and automatic customer-session reset.

## Run locally

For a local simulation without Docker, run `npm run dev:preview` and, in another terminal, `npm run dev:web`. The preview starts an in-memory database, MQTT broker, backend and interactive charger. Its data resets when stopped. Do not start a second station simulator alongside it.

Alternatively, with the existing PostgreSQL/Mosquitto development stack running:

```sh
npm run dev:backend
npm run dev:web
# In another terminal, use the interactive station instead of the one-shot simulator:
npm run simulate:interactive
```

Open <http://localhost:3000/kiosk>. Select the connector, accept 45p/kWh and the £20 demo hold, authorise, start, observe metering, stop and download the receipt. The interactive station remains connected for repeated customers. It sends BootNotification, StatusNotification, Heartbeat, Authorize, StartTransaction, MeterValues and StopTransaction, and responds to RemoteStartTransaction / RemoteStopTransaction. Energy readings are accelerated simulation data, not elapsed-time calculations from the displayed power.

Do not run the old one-shot simulator and interactive station against the same station ID simultaneously: the gateway correctly rejects duplicate station connections. Existing `npm run simulate` still works for the original scripted demo.

Payment test options let you demonstrate a declined authorisation without collecting card information. No real payment provider, unattended terminal or VAT invoicing service is integrated. All monetary screens and receipts are labelled simulation. Integrating an actual payment provider requires selecting its hosted checkout/terminal and implementing provider authorisation, signed webhooks, capture/release, refunds and reconciliation.

## Implemented flow

1. The kiosk receives only station availability and tariff information from its read-only catalogue endpoint.
2. A customer selects the connector and explicitly agrees to the displayed rate and simulated hold. The backend rejects missing agreement or a stale quote.
3. Next.js creates a private customer visit. A random access token is stored only in an HttpOnly, SameSite=Strict cookie; its SHA-256 hash is stored by the backend. The browser receives the non-secret visit ID, not the station idTag or operator key.
4. Payment authorisation atomically reserves the charger and snapshots the agreed tariff. Retries use a visit-scoped idempotency key. A declined simulated payment creates no hold.
5. A start request records a command and sends a real OCPP CALL to the station. The UI distinguishes request acceptance from an actual StartTransaction.
6. Station MeterValues updates energy and estimated cost. MQTT supplies diagnostic power independently. Final cost is not declared until StopTransaction is recorded.
7. A stop request sends RemoteStopTransaction for the transaction owned by that visit. A rejection leaves the transaction active and allows an explicit retry. Disconnects/timeouts leave an unconfirmed outcome, rather than falsely reporting a stop.
8. The final receipt uses stored station meter readings, tariff, cost and simulated settlement. It is unavailable before completion; review-required payments are shown as uncaptured. The receipt explicitly states that it is not a VAT invoice.
9. Done, inactivity or receipt expiry revokes the customer visit and clears browser controls. An unused hold with no potentially accepted start is released. An active or uncertain transaction is not stopped or refunded merely because the touchscreen clears.

## Command integrity and failure handling

Station mutations and customer financial mutations share a consistent station-row lock order. Tariff agreement is rechecked under the authorisation transaction. Commands are persisted before transmission and correlated to their station socket and OCPP message ID.

Repeated start/stop requests reuse the recorded outcome and cannot allocate a second transaction or blindly send the same uncertain command again. Explicit station rejection is retryable. Missing, malformed or disconnected responses become uncertain. A backend failure after persisting a sent command does not cause automatic retransmission. The kiosk cannot infer physical energy delivery from a CALLRESULT alone.

This is a single-process pilot command gateway. It does not yet provide a multi-instance dispatcher/outbox, offline charger reconciliation, remote-command cancellation or certified full OCPP schema/conformance coverage. An uncertain start can still be followed by a legitimate station transaction; a kiosk reset deliberately preserves that authorisation until its normal expiry. Physical local controls remain authoritative.

## Privacy between customers

- **90 seconds without interaction:** clear the visit and cookie. A warning appears for the final 15 seconds. Customers can keep the session open.
- **30 seconds after confirmed completion:** clear the receipt view automatically. “More time” extends it.
- **Done:** clear immediately. Leaving an active charge requires a confirmation explaining that charging continues and kiosk controls will be forgotten.
- **Reload / browser history restore:** begin with a new screen and clear the former visit. The kiosk does not automatically resume a previous visitor's controls.
- **Other tabs:** a BroadcastChannel clears old views; the server checks the expected visit ID against the current HttpOnly cookie to prevent an old tab reading a new customer's visit.
- No customer names, emails, card numbers, charging tokens or receipt contents are saved in localStorage/sessionStorage, the URL or the kiosk's public catalogue. Customer API responses use `Cache-Control: private, no-store`.
- Downloads are an explicit customer action. A browser application cannot remove files already written to the operating system's Downloads folder or clear printer spools. Configure managed Android/kiosk policies for download cleanup, browser history, screenshots, permitted URLs, OS task switching and terminal security.

Clearing controls does not issue a stop command. If a customer abandons an active visit, the vehicle/local station controls must remain available; customer recovery across a reset is not implemented. Before public deployment, provide a separate authenticated recovery journey or appropriate operational support. The operator dashboard is still a local-development interface and is not protected by production user login; a public kiosk must not expose it through an unrestricted browser.

## Configuration and transport

The kiosk is scoped to the backend's configured `CHARGER_ID`, currently one station with connector 1 and a GBP energy-only tariff. The Next.js server forwards its existing `API_KEY`; no operator secret is embedded in client code. Mutations require a matching Origin. For a reverse proxy, set the exact external origin, for example `KIOSK_ORIGIN=https://charging.example.com`; terminate TLS correctly and preserve the trusted host configuration. Local HTTP is for development only.

Backend endpoints require `X-API-Key`. Customer operations additionally require the private `X-Kiosk-Token` and expected `X-Kiosk-Visit` passed by the Next.js server. The browser uses the same-origin `/api/kiosk/…` routes and its HttpOnly cookie. The private server token is never included in the browser's JSON response.

| Endpoint                    | Operation                                             |
| --------------------------- | ----------------------------------------------------- |
| `GET /api/kiosk/chargers`   | Assigned connector availability and advertised tariff |
| `POST /api/kiosk/visit`     | Explicit tariff consent; create a customer visit      |
| `GET /api/kiosk/visit`      | Owned visit, progress and command outcomes            |
| `POST /api/kiosk/authorise` | Simulated approved/declined payment attempt           |
| `POST /api/kiosk/start`     | Owned RemoteStartTransaction request                  |
| `POST /api/kiosk/stop`      | Owned RemoteStopTransaction request                   |
| `GET /api/kiosk/receipt`    | Final simulated receipt, only after StopTransaction   |
| `POST /api/kiosk/reset`     | Revoke visit; release an unused, safe-to-release hold |

Two additive tables, `kiosk_visits` and `kiosk_commands`, are created by the existing repeatable startup schema. Existing charging/payment tables are retained. Embedded preview data resets when its in-memory database stops; native PostgreSQL retains it normally.

## Verification

```sh
npm run test:e2e -- --tags @kiosk
npm run test:e2e:headed -- --tags '@kiosk and @demo'
```

The separate Gherkin feature covers the complete browser flow, receipt arithmetic, decline/retry, missing consent, price changes, command rejection, missing command response, cross-browser ownership, cross-origin mutation, idle/completion reset, cross-tab privacy, duplicate starts and tablet layout. Tests use actual HTTP, WebSocket and MQTT interfaces, an interactive station, and the existing isolated database/browser harness. They do not contact a payment provider or physical charger.
