# Requirement from Product Owner

I am working on a public access charging for EV cars project in UK and EU.

Need to develop the HW and cloud managed platform in three to Four months to a specific commercial terms.

EV charging follow standards

OpenEVSE
ESP32
emonEVSE

Practical Hardware knowledge and experience 
Associated software elements around MQTT, protocols and software skills

Flutter, Dart, NodeJS, NextJS, GoLang, Mobile and Web

Embedded skills and Ubuntu skills.

How and what steps do i need to follow to achieve this kind of application/

Notes from me:
Select charger → check tariff → plug in → authorise payment → start → monitor → stop → receipt.

# Initial Design

# EV Public Charging Platform – UK & EU Development Roadmap

**Project:** EV-Project  
**Version:** 1.0 | **Date:** 25 December 2026  
**Target:** 3–4 months / 16-week controlled pilot

> This document preserves the full roadmap from the project discussion. Visuals are converted to GitHub-compatible Mermaid diagrams, tables and Markdown. Interactive calculators and forms are represented as formulas, examples and checklists. References are retained as direct links; regulatory requirements must be verified for the specific markets and deployment dates.

## Executive summary

Developing a commercially viable public-access EV charging solution within 3–4 months requires an end-to-end IoT, embedded hardware, cloud platform and payment system project, rather than simply a mobile or web application.

Two major products must be developed and integrated:

- **EVSE (Electric Vehicle Supply Equipment):** physical charging station, embedded controller, electrical safety, vehicle communication, connectivity and energy metering.
- **CSMS (Charging Station Management System):** cloud platform for remote charger management, charging sessions, customers, tariffs, payments, monitoring and reporting.

Start with a **7.4 kW / 22 kW AC public charging solution**, leveraging existing EVSE hardware technology rather than designing all electrical hardware from scratch.

A working pilot within 16 weeks is potentially achievable with an experienced multidisciplinary team. Full commercial certification, manufacturing and public deployment may take longer.

## 1. Overall system architecture

```mermaid
flowchart TD
    EV["Electric vehicle — Type 2 / IEC 61851"]
    subgraph EVSE["EV charging station (EVSE)"]
        M["Metering & safety"]
        C["EVSE controller"]
        G["ESP32 gateway"]
        M --- C --- G
        NET["RFID / Ethernet / Wi-Fi / 4G"]
        G --- NET
    end
    EV <--> C
    subgraph CLOUD["Cloud management platform"]
        O["OCPP server"]
        D["Device management"]
        Q["MQTT broker"]
        S["Session management"]
        P["Payments & tariffs"]
        DB[("PostgreSQL")]
        O --- D
        O --- S
        Q --- D
        S --- P
        D --- DB
        S --- DB
        P --- DB
    end
    G <-->|"OCPP / WebSocket TLS"| O
    G -->|"MQTT / TLS telemetry"| Q
    CLOUD --> F["Flutter driver app"]
    CLOUD --> W["Next.js admin portal / guest web"]
    CLOUD --> X["External APIs / OCPI / payments"]
    SEC["Security • Monitoring • CI/CD • Automated testing"]
    SEC -.-> EVSE
    SEC -.-> CLOUD
```

**Electrical safety must be controlled locally** by the charging station, independently of the cloud, mobile app or MQTT. Network failure or cloud outage must never compromise safety.

## 2. EV charging ecosystem and protocols

OpenEVSE, ESP32 and emonEVSE are implementation technologies, rather than formal charging standards.

| Technology / protocol | Purpose | Priority |
|---|---|---|
| IEC 61851 | EV charging and electrical control requirements | Essential |
| IEC 62196 | Charging connectors, including Type 2 | Essential |
| OCPP 1.6J | Charger-to-cloud communication | Essential for initial design |
| OCPP 2.0.1 | Enhanced security, transactions and device management | High |
| OCPI 2.2.1 | Roaming, tariffs, operator interoperability | Essential to assess |
| MQTT | Internal IoT messaging and telemetry | High |
| Modbus RTU/TCP | Energy meter and industrial device communication | High |
| ISO 15118 | Vehicle communication and Plug & Charge | Future scope |
| WebSocket | Persistent charger-to-cloud connection | Essential |
| REST API | Mobile, web and third-party integrations | Essential |
| TLS | Secure device and application communication | Essential |

### OCPP vs MQTT vs OCPI

```mermaid
flowchart LR
    EV["Electric vehicle"] <-->|IEC 61851| CH["EV charger"]
    CH <-->|OCPP| CS["CSMS cloud"]
    CH <-->|MQTT| IOT["IoT services"]
    CS <-->|OCPI| RP["Roaming partners"]
```

- **OCPP:** standard charger management and transactions.
- **MQTT:** IoT diagnostics, telemetry and internal events.
- **OCPI:** charging network interoperability.

Use OCPP as the primary charger-to-cloud interface; MQTT complements it, not replaces it.

## 3. UK and EU regulatory compliance

Consider compliance from week one, not after development.

### UK – Public Charge Point Regulations 2023

| Requirement | Implementation needed |
|---|---|
| Price transparency | Display charging price in pence/kWh |
| Contactless payment | Required for new paid public chargers rated 8 kW and above (and applicable existing rapid chargers) |
| Payment roaming | Integration with at least one third-party roaming provider |
| Reliability | 99% annual network-average reliability for rapid chargers of 50 kW and above |
| Customer support | Free, staffed 24/7 telephone helpline |
| Open data | OCPI-based public charger information |
| Status updates | Reflect EVSE status changes in published data within 30 seconds |

Requirements are subject to statutory scope and exemptions, including certain micro-business exemptions. Confirm applicability to the commercial operating model.

Official reference: [UK Public Charge Point Regulations guidance](https://www.gov.uk/guidance/regulations-public-charge-points).

### EU compliance

- AFIR – Alternative Fuels Infrastructure Regulation (EU 2023/1804).
- CE marking and applicable product conformity requirements.
- Low Voltage Directive, EMC Directive and Radio Equipment Directive, as applicable.
- GDPR and payment security.
- Energy metering and country-specific billing requirements, including MID and German Eichrecht where applicable.
- Ad-hoc charging without mandatory customer registration.

Under EU AFIR Article 5, public chargers deployed from 13 April 2024 must support ad-hoc electronic payments. Secure web-based payments, such as QR payments, are permitted for chargers below 50 kW, subject to applicable requirements. Do not assume app-only or QR-only payment meets every market's requirements.

Engage an electrical compliance specialist and product certification laboratory during the first two weeks.

Official reference: [EU AFIR Regulation](https://eur-lex.europa.eu/eli/reg/2023/1804).

## 4. Hardware development

### 4.1 OpenEVSE, emonEVSE and ESP32

| Technology | Purpose | Reference |
|---|---|---|
| OpenEVSE | Open-source charging controller platform for vehicle interfacing, charging state management and local safety functions; potential prototype starting point | [Controller](https://github.com/OpenEVSE/open_evse) |
| emonEVSE | OpenEVSE-based charging solution integrated with OpenEnergyMonitor for energy monitoring and charging management | [OpenEnergyMonitor](https://openenergymonitor.org/) |
| ESP32 | Embedded networking, MQTT, OCPP, configuration, telemetry and firmware upgrades | [ESP-IDF](https://github.com/espressif/esp-idf) |

OpenEVSE provides ESP32 gateway firmware supporting MQTT, OCPP 1.6J, RFID, HTTP APIs and OTA updates. Validate actual coverage and interoperability against the selected firmware release.

### 4.2 Hardware components

| Component | Responsibility |
|---|---|
| EVSE controller | Vehicle charging control and local safety |
| ESP32 gateway | Networking and cloud communication |
| Type 2 socket | Vehicle charging connection |
| Contactor | Switching electrical power |
| Energy meter | Measuring billable electricity consumption |
| RCD / RDC-DD protection | Electrical leakage protection |
| Temperature sensors | Overheating detection |
| RFID reader | Customer identification |
| 4G modem | Internet connectivity |
| Ethernet module | Stable wired connectivity |
| Display / LED | Charging status and user instructions |
| Contactless terminal | Public card payments |
| Outdoor enclosure | Environmental and physical protection |
| Surge protection | Electrical transient protection |

These are functional components, not a validated electrical design or bill of materials.

### 4.3 Vehicle charging lifecycle

```mermaid
stateDiagram-v2
    [*] --> Disconnected
    state "State A: Disconnected" as Disconnected
    state "State B: EV connected" as Connected
    state "State C: EV ready" as Ready
    state "Charging: Energy delivery" as Charging
    state "Fault: isolate power safely" as Fault
    Disconnected --> Connected: Plug in
    Connected --> Ready: EV requests charging
    Ready --> Charging: Authorised and local checks pass
    Charging --> Ready: Energy delivery stops
    Ready --> Connected: EV no longer requests charging
    Connected --> Disconnected: Unplug
    Connected --> Fault: Fault detected
    Ready --> Fault: Fault detected
    Charging --> Fault: Fault detected
```

Simplified normal charging sequence; actual IEC 61851 state transitions and safety interlocks are more extensive. Embedded engineers need Control Pilot (CP), Proximity Pilot (PP), PWM signalling, socket locking, contactor feedback, earth fault detection and vehicle state machine knowledge. High-voltage design and testing must be done by suitably qualified electrical engineers.

## 5. Embedded software development

| Area | Technology |
|---|---|
| Programming | C / C++ |
| Microcontroller | ESP32 |
| Operating system | FreeRTOS |
| SDK | ESP-IDF / Arduino framework |
| Build tools | PlatformIO |
| IDE | VS Code |
| Communication | UART, SPI, I2C, RS485 |
| IoT messaging | MQTT over TLS |
| Charger management | OCPP over secure WebSocket |
| Local storage | NVS / LittleFS |
| Firmware deployment | Signed OTA with rollback |
| Development OS | Ubuntu Linux |

OpenEVSE uses RAPI, a serial communication protocol, between the EVSE controller and ESP32 gateway.

```mermaid
flowchart LR
    A["EVSE controller and local safety"] <-->|RAPI serial| B["ESP32 gateway"]
    B <--> C["Wi-Fi / Ethernet / 4G"]
    C <-->|OCPP / WSS| D["CSMS"]
    C <-->|MQTT / TLS| E["IoT broker"]
    B --- F["NVS / LittleFS"]
    B --- G["Signed OTA / rollback"]
```

Firmware responsibilities:

- Device provisioning and connectivity recovery.
- Offline authorisation policies.
- Meter data collection and persistent transaction records.
- Watchdog recovery.
- Secure firmware updates.
- Cloud communication.
- Never allow remote commands to override local electrical safety limits.

### Source repositories

| Repository | Purpose |
|---|---|
| [OpenEVSE Controller](https://github.com/OpenEVSE/open_evse) | Charging controller firmware |
| [OpenEVSE ESP32 Firmware](https://github.com/OpenEVSE/openevse_esp32_firmware) | Gateway firmware |
| [MicroOcpp](https://github.com/matth-x/MicroOcpp) | Embedded OCPP implementation |
| [ESP-IDF](https://github.com/espressif/esp-idf) | ESP32 development framework |
| [EVerest](https://github.com/EVerest/everest-core) | Alternative EV charging software stack |

**Commercial licensing risk:** OpenEVSE ESP32 firmware is GPLv3 licensed. Review source distribution obligations, third-party dependencies and the IP agreement before modifying and distributing firmware commercially.

## 6. Cloud charging management platform (CSMS)

Likely the largest software development workstream.

| Layer | Recommended technology |
|---|---|
| OCPP gateway | Node.js / TypeScript |
| Backend REST APIs | NestJS |
| High-throughput services | Go, if needed |
| Web administration | Next.js / React |
| Mobile application | Flutter / Dart |
| Database | PostgreSQL |
| Geospatial queries | PostGIS |
| Cache | Redis |
| MQTT broker | EMQX / Mosquitto |
| Authentication | Keycloak or managed identity |
| Payment | Hosted gateway and unattended terminal provider |
| Infrastructure | AWS or Azure |
| Containerisation | Docker |
| Infrastructure as code | Terraform |
| Monitoring | Prometheus / Grafana |
| CI/CD | GitHub Actions |
| Host OS | Ubuntu |

Start with a modular Node.js backend rather than many microservices across Node.js and Go. Introduce Go when measurable performance/scalability requirements justify it.

### Cloud modules

| Module | Responsibilities |
|---|---|
| Device management | Registration, provisioning, configuration, certificates, firmware |
| Charging session management | Authorisation, remote start/stop, readings, transaction reconciliation |
| Payments and billing | Pre-authorisation, settlement, tariffs, receipts, refunds, VAT |
| Location and availability | Sites, connectors, locations, availability, public data |
| Customer and operator management | Drivers, RFID cards, organisations, role-based access |
| Roaming management | OCPI, partner tokens, sessions, charge detail records |
| Monitoring and diagnostics | Heartbeats, faults, uptime and dashboards |
| Commercial reporting | Revenue, utilisation, energy, site-owner settlements |

### Existing open-source CSMS platforms

Conduct a two-week technical evaluation before building the OCPP server from scratch.

| Platform | Technology |
|---|---|
| [CitrineOS](https://github.com/citrineos/citrineos-core) | TypeScript-based CSMS focused on OCPP 2.0.1 |
| [SteVe](https://github.com/steve-community/steve) | Java-based OCPP management system |
| [Ballerina ecosystem](https://github.com/ballerina-platform) | Integration ecosystem to investigate |

CitrineOS and SteVe are useful starting points. Match chosen software to required OCPP version and licensing model.

## 7. OCPP protocol implementation

Start with OCPP 1.6J if using existing OpenEVSE firmware. Evaluate 2.0.1 separately; versions are not directly backwards-compatible.

| OCPP 1.6J message | Direction | Purpose |
|---|---|---|
| BootNotification | Charger → Cloud | Device registration |
| Heartbeat | Charger → Cloud | Connection monitoring |
| StatusNotification | Charger → Cloud | Charger status |
| Authorize | Charger → Cloud | User authorisation |
| StartTransaction | Charger → Cloud | Start charging record |
| MeterValues | Charger → Cloud | Energy consumption |
| StopTransaction | Charger → Cloud | End charging record |
| RemoteStartTransaction | Cloud → Charger | Request charging start |
| RemoteStopTransaction | Cloud → Charger | Request charging stop |
| Reset | Cloud → Charger | Device restart |
| ChangeConfiguration | Cloud → Charger | Update settings |
| UpdateFirmware | Cloud → Charger | Firmware deployment |
| SetChargingProfile | Cloud → Charger | Power management |
| GetDiagnostics | Cloud → Charger | Diagnostic logs |
| UnlockConnector | Cloud → Charger | Request connector unlock |

Example request:

```json
[
  2,
  "msg-001",
  "BootNotification",
  {
    "chargePointVendor": "MyEV",
    "chargePointModel": "AC-22KW",
    "chargePointSerialNumber": "EVSE-00001",
    "firmwareVersion": "1.0.0"
  }
]
```

Cloud response:

```json
[
  3,
  "msg-001",
  {
    "status": "Accepted",
    "currentTime": "2026-12-01T14:00:00Z",
    "interval": 60
  }
]
```

```mermaid
sequenceDiagram
    participant Charger
    participant CSMS
    Charger->>CSMS: Open WebSocket (OCPP 1.6J)
    Charger->>CSMS: BootNotification
    CSMS-->>Charger: Accepted, currentTime, interval
    Charger->>CSMS: StatusNotification (Available)
    CSMS-->>Charger: Confirmation
    loop Configured heartbeat interval
        Charger->>CSMS: Heartbeat
        CSMS-->>Charger: Current time
    end
```

Official specification: [Open Charge Alliance](https://openchargealliance.org/).

## 8. MQTT implementation

MQTT is a lightweight publish/subscribe protocol for IoT devices. Use it for diagnostics while OCPP handles standardised charging transactions.

```mermaid
flowchart LR
    C1["Charger 001"] --> B["MQTT broker"]
    C2["Charger 002"] --> B
    C3["Charger 003"] --> B
    B --> M["Monitoring"]
    B --> D["Diagnostics"]
    B --> S["Data storage"]
```

Suggested internal MQTT topic structure:

```text
evse/UK/EVSE-001/status
evse/UK/EVSE-001/telemetry
evse/UK/EVSE-001/temperature
evse/UK/EVSE-001/fault
evse/UK/EVSE-001/heartbeat
evse/UK/EVSE-001/diagnostics
```

Example telemetry:

```json
{
  "chargerId": "EVSE-001",
  "connectorId": 1,
  "status": "Charging",
  "voltage": 230,
  "current": 32,
  "powerKw": 7.36,
  "sessionEnergyKwh": 12.5,
  "temperature": 36.5,
  "firmwareVersion": "1.0.0"
}
```

Proposed topic conventions, not default OpenEVSE topics. Implement MQTT QoS, Last Will and Testament, retained messages, per-device access control, TLS authentication and reconnection handling.

[OpenEVSE MQTT developer guide](https://github.com/OpenEVSE/openevse_esp32_firmware/blob/master/docs/Developers_Guide_MQTT.md)

## 9. Mobile application – Flutter and Dart

Support Android and iOS from a shared codebase. MVP: locate chargers, view availability, QR scan, start/stop sessions, live consumption, receipts and charging history.

### Driver journey / visual mockup

```mermaid
flowchart LR
    A["Find a charger<br/>Map and availability<br/>AC 22 kW<br/>Available · £0.45/kWh"] --> B["View charger / scan QR"]
    B --> C["Authorise payment"]
    C --> D["Live charging<br/>12.5 kWh<br/>7.36 kW<br/>£5.63<br/>Stop charging"]
    D --> E["Charging complete<br/>Payment successful: £5.63<br/>12.5 kWh at £0.45/kWh<br/>Download receipt"]
```

Illustrative sample values, not actual data.

**Guest web payment is more important than mandatory app installation.** Develop mobile-responsive Next.js guest charging first; build Flutter in parallel or in the next release.

## 10. Web administration portal – Next.js

For charge point operators, technicians, support teams and site owners.

### Dashboard concept (demo data)

| Total connectors | Online | Today's energy | Today's revenue |
|---:|---:|---:|---:|
| 250 | 242 | 1,420 kWh | £639.00 |

```mermaid
pie showData
    title Connector status (250 connectors)
    "Available" : 148
    "Charging" : 90
    "Reserved" : 4
    "Offline" : 8
```

```mermaid
xychart-beta
    title "Energy delivered per day (demo)"
    x-axis ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    y-axis "kWh" 0 --> 2000
    bar [950, 1200, 1450, 1550, 1680, 1550, 1420]
```

| Day | Energy (kWh) |
|---|---:|
| Mon | 950 |
| Tue | 1,200 |
| Wed | 1,450 |
| Thu | 1,550 |
| Fri | 1,680 |
| Sat | 1,550 |
| Sun | 1,420 |

### Live charger monitoring

| Charger | Status | Power |
|---|---|---:|
| EVSE-001 | Charging | 7.4 kW |
| EVSE-002 | Available | 0 kW |
| EVSE-003 | Charging | 21.2 kW |
| EVSE-004 | Faulted | 0 kW |
| EVSE-005 | Offline | — |

Additional portal features: remote diagnostics, tariffs, firmware rollout, user permissions, transaction exports, payment reconciliation, site configuration and audit history.

## 11. End-to-end charging and payment workflow

```mermaid
flowchart TD
    A["1. Driver connects EV"] --> B["2. Select charger: QR, contactless, RFID or app"]
    B --> C["3. Cloud validates availability and displays tariff"]
    C --> D["4. Payment or roaming authorisation"]
    D --> E{"Authorised?"}
    E -- No --> R["Reject / explain / retry"]
    E -- Yes --> F["5. CSMS requests OCPP charging start where appropriate"]
    F --> G{"6. Local safety checks pass?"}
    G -- No --> H["Release authorisation / refund as appropriate"]
    G -- Yes --> I["7. Charge and report readings & transaction data"]
    I --> J["8. Driver or vehicle ends charging"]
    J --> K["9. Calculate final cost using validated meter readings"]
    K --> L["10. Settle payment, release unused authorisation and issue receipt"]
```

```mermaid
sequenceDiagram
    actor Driver
    participant Web as Guest web / app / terminal
    participant CSMS
    participant Payment as Payment provider
    participant EVSE
    Driver->>Web: Select charger
    Web->>CSMS: Check availability and tariff
    CSMS-->>Web: Tariff and availability
    Web->>Payment: Authorise payment
    Payment-->>CSMS: Confirm authorisation
    CSMS->>EVSE: RemoteStartTransaction (where applicable)
    EVSE-->>CSMS: Request accepted or rejected
    Note over EVSE: Local electrical safety checks
    alt Charging permitted
        EVSE->>CSMS: StartTransaction
        CSMS-->>EVSE: Transaction ID
        loop During charging
            EVSE->>CSMS: MeterValues
            CSMS-->>Web: Live session details
        end
        Driver->>Web: Stop (or EV ends session)
        opt Remote stop
            Web->>CSMS: Stop request
            CSMS->>EVSE: RemoteStopTransaction
        end
        EVSE->>CSMS: StopTransaction
        CSMS->>Payment: Capture final cost
        Payment-->>CSMS: Settlement status
        CSMS-->>Web: Receipt
    else Charging fails
        CSMS->>Payment: Release authorisation / refund
        CSMS-->>Web: Failure and next steps
    end
```

Important exceptional scenarios: payment success followed by charge failure, charger restart during a transaction, duplicate OCPP messages, delayed payment webhooks, disconnection, interrupted settlement.

## 12. Database design

Conceptual model (not a final physical schema):

```mermaid
erDiagram
    ORGANISATION ||--o{ CHARGING_SITE : owns
    CHARGING_SITE ||--o{ CHARGE_POINT : contains
    CHARGE_POINT ||--o{ CONNECTOR : exposes
    CONNECTOR ||--o{ CHARGING_SESSION : hosts
    CUSTOMER_TOKEN ||--o{ CHARGING_SESSION : authorises
    TARIFF ||--o{ CHARGING_SESSION : prices
    CHARGING_SESSION ||--o{ PAYMENT_CDR : reconciles
    CHARGING_SESSION ||--o{ METER_READING : records
    ORGANISATION {
        uuid organisation_id PK
    }
    CHARGING_SITE {
        uuid site_id PK
    }
    CHARGE_POINT {
        uuid charger_id PK
    }
    CONNECTOR {
        uuid connector_id PK
    }
    CUSTOMER_TOKEN {
        uuid customer_id PK
    }
    TARIFF {
        uuid tariff_id PK
    }
    CHARGING_SESSION {
        uuid session_id PK
    }
    PAYMENT_CDR {
        uuid payment_id PK
    }
    METER_READING {
        uuid reading_id PK
    }
```

Additional tables: device certificates, configuration, firmware versions, audit logs, fault events, roaming partners, payment reconciliation. Financial transactions require idempotency, traceability and immutable tariff snapshots. Use decimal or integer minor units instead of floating-point monetary values.

## 13. Four-month development plan

Run hardware, cloud, embedded, apps, payments, compliance and QA workstreams in parallel.

### 16-week delivery roadmap

```mermaid
gantt
    title 16-week delivery roadmap (illustrative start)
    dateFormat YYYY-MM-DD
    axisFormat %d %b
    section Architecture
    Requirements and design :a, 2027-01-04, 2w
    section Hardware and embedded
    Hardware prototype :b, 2027-01-04, 6w
    Firmware :c, 2027-01-11, 11w
    section Platform
    OCPP and cloud :d, 2027-01-11, 12w
    MQTT and IoT :e, 2027-01-18, 7w
    Web portal :f, 2027-01-25, 9w
    Flutter app :g, 2027-02-01, 9w
    Payment and OCPI :h, 2027-01-18, 12w
    section Assurance and release
    QA automation :i, 2027-01-11, 15w
    Compliance :j, 2027-01-04, 16w
    System pilot :k, 2027-03-29, 4w
```

The dates above are illustrative placeholders; the original plan is relative to kickoff. Certification and external approvals may extend beyond week 16.

| Period | Main activities | Expected deliverable |
|---|---|---|
| Weeks 1–2 | Requirements, architecture, hardware selection, compliance, licensing | Approved design |
| Weeks 3–4 | Embedded setup, MQTT, OCPP proof of concept, hardware prototype | Charger connected to cloud |
| Weeks 5–6 | Device management, session APIs, metering | Working remote charging |
| Weeks 7–8 | Tariffs, payments, RFID, guest web journey | Paid charging in test environment |
| Weeks 9–10 | Mobile app, portal, OCPI, monitoring | Integrated platform |
| Weeks 11–12 | Offline recovery, security, hardware integration | Feature-complete MVP |
| Weeks 13–14 | System integration, performance, pre-compliance | Release candidate |
| Weeks 15–16 | Controlled pilot, defect resolution, operational readiness | Pilot handover |

## 14. Testing and quality engineering strategy

Karthee's experience in test architecture, API automation, Playwright, performance testing and CI/CD is highly relevant to platform architecture and end-to-end quality engineering. Embedded and electrical verification require specialist disciplines.

```mermaid
flowchart BT
    A["Unit and component testing — widest coverage"] --> B["API / OCPP / MQTT testing"]
    B --> C["End-to-end integration"]
    C --> D["Hardware-in-the-loop"]
    D --> E["Real EV testing — targeted coverage"]
    F["Cross-cutting: security, performance, safety, compliance"] -.-> A
    F -.-> E
```

| Testing area | Tools |
|---|---|
| Embedded unit testing | Unity, PlatformIO |
| Hardware-in-the-loop | EVSE test equipment, Python, pytest |
| OCPP testing | Charger simulator, OCA test tooling |
| MQTT testing | Python Paho, MQTT Explorer |
| API automation | Playwright API, Postman, pytest |
| Contract testing | Pact, JSON Schema |
| Web automation | Playwright TypeScript |
| Flutter automation | Flutter integration_test, Patrol |
| Performance | k6, Gatling |
| Network resilience | Toxiproxy, Linux netem |
| Security testing | OWASP ZAP, Trivy |
| Reporting | Allure |
| Continuous integration | GitHub Actions |

### Critical test scenarios

| Scenario | Expected behaviour |
|---|---|
| Cloud unavailable | Safe local operation according to offline policy |
| Internet disconnected during charging | Preserve transaction and meter data |
| Power failure | Safe shutdown and controlled recovery |
| Duplicate start command | No duplicate transaction |
| Duplicate payment webhook | No double charging |
| Overheating | Local safety shutdown or permitted derating |
| Energy meter unavailable | Prevent unverified billing |
| Firmware update failure | Recover to validated firmware |
| Invalid device certificate | Reject unauthorised connection |
| Simultaneous customer requests | Prevent double allocation |
| Tariff changes during session | Honour agreed charging price |
| Payment succeeds but charger fails | Release authorisation or refund appropriately |

Performance testing should simulate hundreds or thousands of virtual chargers without physical hardware for every test.

## 15. Suggested project repository structure

Start with a shared repository with separated workstreams:

```text
ev-charging-platform/
├── firmware/
│   ├── evse-controller/
│   ├── esp32-gateway/
│   └── firmware-tests/
├── hardware/
│   ├── schematics/
│   ├── pcb-design/
│   ├── bill-of-materials/
│   └── compliance/
├── backend/
│   ├── ocpp-gateway/
│   ├── device-management/
│   ├── charging-sessions/
│   ├── payment/
│   ├── tariffs/
│   ├── ocpi/
│   └── telemetry/
├── frontend/
│   ├── admin-portal/
│   ├── guest-charging/
│   └── flutter-app/
├── simulators/
│   ├── ocpp-charger/
│   ├── mqtt-device/
│   └── meter-simulator/
├── automation/
│   ├── api-tests/
│   ├── web-tests/
│   ├── protocol-tests/
│   ├── hardware-tests/
│   └── performance-tests/
├── infrastructure/
│   ├── docker/
│   ├── terraform/
│   └── monitoring/
├── docs/
│   ├── architecture/
│   ├── requirements/
│   ├── security/
│   └── regulatory/
└── .github/workflows/
```

GPL-covered firmware and proprietary cloud software may benefit from separate repositories and release processes following a licensing review.

## 16. Team required for four-month delivery

| Role | Resources |
|---|---:|
| Solution / Technical Architect | 1 |
| Electrical hardware engineer | 1–2 |
| Embedded firmware engineer | 1–2 |
| Backend / OCPP engineers | 2 |
| Flutter developer | 1 |
| Next.js developer | 1 |
| DevOps / Cloud engineer | 1 |
| QA / Test automation engineer | 1–2 |
| Product / Business analyst | 1 |
| Compliance specialist | Part-time / external |

Approximately 8–12 core resources depending on skill overlap and reuse.

### Indicative development budget

Original interactive calculator inputs and ranges:

| Input | Default | Range / usage |
|---|---:|---|
| Engineers | 8 | 2–15 |
| Blended daily rate | £400 | Adjustable |
| Duration | 16 weeks | 12–24 |
| Hardware and prototypes | £15,000 | Adjustable |
| Compliance and lab budget | £25,000 | Adjustable |
| Contingency | 15% | 0–30% |

Formula:

```text
Labour = engineers × blended daily rate × weeks × 5
Base cost = labour + hardware + compliance
Contingency = base cost × contingency percentage
Estimated cost = base cost + contingency
```

| Cost element | Example |
|---|---:|
| Engineering (8 × £400 × 16 × 5) | £256,000 |
| Hardware | £15,000 |
| Compliance | £25,000 |
| Subtotal | £296,000 |
| Contingency (15%) | £44,400 |
| **Total** | **£340,400** |

```mermaid
pie showData
    title Indicative development budget (GBP)
    "Engineering" : 256000
    "Hardware" : 15000
    "Compliance" : 25000
    "Contingency" : 44400
```

Planning assumptions only, not supplier quotations. Excludes VAT, production manufacturing, site installation, ongoing cloud costs and support operations.

## 17. Personal learning roadmap

| Priority | Subject | Learning focus |
|---|---|---|
| 1 | EV charging fundamentals | AC/DC, Type 2, CP/PP, EVSE states |
| 2 | OCPP | Messages, WebSockets, transactions |
| 3 | MQTT | Broker, topics, QoS, TLS |
| 4 | OpenEVSE | Firmware architecture, RAPI |
| 5 | ESP32 | C++, FreeRTOS, PlatformIO |
| 6 | Node.js | NestJS, WebSockets, backend services |
| 7 | OCPI | Locations, tokens, sessions, CDRs |
| 8 | Ubuntu | Networking, serial devices, services |
| 9 | Next.js | Admin portal and guest charging |
| 10 | Flutter / Dart | Mobile application |
| 11 | Payment systems | Authorisation, capture, refunds |
| 12 | Electrical compliance | EVSE safety and regulatory requirements |

You do not need to become an electrical engineer to lead the project, but you need sufficient knowledge to define interfaces, assess risks and understand system behaviour.

## 18. Practical first-week implementation plan

- [ ] **Day 1:** Study EVSE fundamentals and OCPP 1.6J specifications.
- [ ] **Day 2:** Set up Ubuntu, Docker, Node.js, VS Code and PlatformIO.
- [ ] **Day 3:** Install Mosquitto and test MQTT publish/subscribe.
- [ ] **Day 4:** Set up an OCPP server and virtual charge point.
- [ ] **Day 5:** Implement BootNotification, Heartbeat and StatusNotification.
- [ ] **Day 6:** Connect simulated charging sessions to PostgreSQL and a basic web dashboard.
- [ ] **Day 7:** Demonstrate an end-to-end simulated charging transaction.

### Set up MQTT on Ubuntu

```bash
sudo apt update
sudo apt install -y mosquitto mosquitto-clients
sudo systemctl enable --now mosquitto
```

Terminal 1 – subscribe:

```bash
mosquitto_sub -h localhost -t "evse/#" -v
```

Terminal 2 – publish:

```bash
mosquitto_pub -h localhost \
  -t "evse/EVSE-001/status" \
  -m '{"status":"Available"}'
```

Basic simulation of a charging station communicating with the IoT platform. Suitable for local development, not a production broker configuration.

## 19. Commercial decisions before accepting delivery commitment

Fill in the following project requirements; these decisions significantly affect budget, team and delivery.

### 1. Type of charging station

- [ ] AC – 7.4 kW
- [ ] AC – 11 / 22 kW
- [ ] DC – 50 to 150 kW
- [ ] Both AC and DC

### 2. Hardware approach

- [ ] Use existing compliant chargers
- [ ] Customise OpenEVSE / emonEVSE
- [ ] Design hardware and PCB from scratch

### 3. Expected delivery after four months

- [ ] Working proof of concept
- [ ] Controlled pilot deployment
- [ ] Certified commercial product

### 4. Expected scale

- [ ] 1–10 stations
- [ ] 10–100 stations
- [ ] 100–1,000 stations
- [ ] 1,000+ stations

### 5. Initial target market

- [ ] UK first
- [ ] UK and EU simultaneously
- [ ] EU first

### 6. Available development budget

- [ ] Below £50,000
- [ ] £50,000–£100,000
- [ ] £100,000–£250,000
- [ ] Above £250,000

### 7. Existing team and technical expertise

Number of developers, hardware engineers, existing software and resources: **TBD**

### 8. Commercial business model

- [ ] Own and operate charging stations
- [ ] Sell chargers and cloud subscriptions
- [ ] White-label charging platform
- [ ] Develop solution for a client

Use selected answers to prepare the detailed implementation plan, architecture, commercial estimate and MVP backlog.

## 20. Overall recommendation

Adopt an **AC-first, open-source-assisted and simulation-first development strategy**.

| Component | Initial decision |
|---|---|
| Hardware | Existing compliant AC hardware or OpenEVSE prototype |
| Embedded | ESP32 with existing controller firmware |
| Protocol | OCPP 1.6J initially |
| IoT | MQTT over TLS |
| Backend | Node.js / NestJS |
| Database | PostgreSQL |
| Web | Next.js |
| Mobile | Flutter |
| Roaming | OCPI |
| Infrastructure | Docker, AWS or Azure |
| Quality | Automated protocol, API, UI and hardware-in-the-loop testing |
| Delivery | 16-week controlled pilot |

**Important assumptions and blockers:** AC charging, reuse of existing technology, parallel engineering teams and pilot delivery rather than a fully certified mass-market product. Actual commercial terms, existing hardware designs, target EU countries, budget and team size remain unknown. Schedule and budget cannot be guaranteed until confirmed. Hardware conformity assessment, payment-provider onboarding and roaming integrations may be critical-path dependencies.

**First technical milestone:** one simulated EV charger communicates with the cloud management platform using OCPP, reports MQTT telemetry, and completes a simulated paid charging transaction.

```mermaid
flowchart LR
    A["Virtual charge point"] --> B["OCPP CSMS"]
    A --> C["MQTT telemetry"]
    B --> D["Simulated paid charging transaction"]
    C --> D
    D --> E["Integrate physical OpenEVSE / ESP32 under qualified supervision"]
    E --> F["Controlled pilot after applicable approvals"]
```

Integrate physical hardware only after the simulated end-to-end flow works. This allows hardware, cloud, web, mobile and test automation development to progress in parallel without waiting for production hardware.

---

**Rendering note:** Mermaid diagrams render in compatible GitHub Markdown previews and Mermaid-enabled IDEs. The tables and descriptive text remain readable in plain Markdown. No proprietary interactive chat components are required.
