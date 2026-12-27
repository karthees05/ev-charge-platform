# Live charging map

The Next.js map at `/map` displays our platform's provisioned charging points. Start the existing backend/web stack, or `npm run dev:preview` plus `npm run dev:web`, and open <http://localhost:3000/map>. Use the kiosk in a separate tab to start/stop a simulated charge and watch the map update.

## Delivered behaviour

- Interactive Leaflet map with pan, zoom, keyboard-accessible markers and a Fit results control.
- Station list and map share search by name, ID or address and filters for Available, Charging, Reserved, Offline, Faulted and other reported states.
- Selecting a marker or list result opens location, connector, maximum rated power, status, last contact and recent reported power.
- An open transaction displays its start time, cumulative metered energy and meter timestamp. No customer identity, session/payment ID, billing amount or control credential is published. This map is read-only; it cannot take over another customer's charging controls.
- Refreshes every five seconds using no-store HTTP requests, with cancellation and bounded timeouts. Failed updates keep the last snapshot, label availability Unconfirmed and remove live power. Recovery happens automatically.
- A heartbeat older than 180 seconds makes the station Offline even if its transaction remains open. Offline transactions are shown as last reported sessions, not confirmed current energy delivery. MQTT power older than 30 seconds is omitted. A current open transaction also need not imply energy is flowing; check reported power/meter times and station status.
- The map plots only configured coordinates. Missing locations are counted, never assigned invented coordinates. No background tile access is needed to use the list, filters, station details or live feed; tile failures display a warning.

## Location data

An additive `charger_locations` table stores one location per charger. The existing platform still supports connector 1. Repeatable migration inserts an illustrative London location for the configured pilot charger only when no location exists; it does not overwrite existing location metadata. Every seeded location has `demo_location=true`. No other fake live stations are generated.

For a real site, an authorised operator must configure its name, address, latitude, longitude, connector type, maximum rated power and demo flag through a controlled provisioning process. Database constraints check latitude/longitude ranges and positive rated power. There is currently no location-editing UI/API. Provisioned chargers without a location are not plotted. Station provisioning/authentication remains governed by the existing single-station pilot configuration.

## API and privacy

`GET /api/map` on the backend requires the operator API key. The same-origin Next.js `/api/map` proxy keeps that key server-side and exposes only this purpose-built read-only dataset, not the operator overview. The feed contains `mode`, `updatedAt`, `unmappedCount` and `points`:

- Station ID, name/address, coordinates, connector metadata and demo-location flag.
- Derived status, station-reported status, online flag and last contact.
- Fresh diagnostic power or null.
- An optional active-session summary: `startedAt`, `energyKwh` and `meterUpdatedAt` only.

Map status gives Offline precedence over stored station state; faults/unavailability retain precedence over an open transaction. Otherwise an open transaction shows Charging and an unexpired unused authorisation shows Reserved. Session energy comes from cumulative OCPP readings. Neither MQTT diagnostics nor a map visit creates a transaction or bills energy. The active-session query is independent of the operator dashboard's latest-100 history limit.

## Basemap and deployment

Leaflet 1.9 is bundled locally. Background tiles load directly in the browser from `https://tile.openstreetmap.org/{z}/{x}/{y}.png` by default, with visible OpenStreetMap copyright attribution. Normal browser caching applies; no tile scraping, prefetching, offline downloads or proxy cache bypass is used. Tile access discloses ordinary browser request data and the viewed area to the tile provider. The app does not request the customer's GPS location.

Set `NEXT_PUBLIC_MAP_TILE_URL` before building to change the raster tile template. Provider-required attribution must also be updated in `app/map/charging-map.tsx`; do not remove the attribution control. Use an appropriate production tile provider or your own hosting and review capacity, privacy and service terms before public rollout. The community service provides no availability guarantee. See the [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/) and [Leaflet 1.9 reference](https://leafletjs.com/reference-1.9.4.html).

External network data requires an authorised/licensed integration, such as applicable operator feeds or OCPI. This feature uses no Zapmap data and does not embed or scrape its map.

## Verification

```sh
npm run test:e2e -- --tags @map
```

`e2e/features/07-live-map.feature` covers marker selection, live start/meter/stop updates, search, filters, reservations, faults, offline sessions, backend outage/recovery, initial errors, tile failure, missing coordinates, mobile layout and feed privacy/authentication. Browser tests stub only external background tiles; station/session data uses the actual HTTP/OCPP/database interfaces.

Production follow-ups are tracked as MAP-01 through MAP-03 in the root README. Clustering, connector/power filters, GPS, route planning, customer account recovery, multi-network coverage and push/WebSocket map updates are not implemented. Five-second polling reflects our simulator, not a public network's live feed.
