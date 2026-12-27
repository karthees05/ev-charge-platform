#!/usr/bin/env python3
"""Generate the two standalone SVGs from editable component/flow descriptions.
Uses Python's standard library; no network, fonts or bitmap dependencies.
"""
from html import escape
from pathlib import Path
import textwrap

HERE = Path(__file__).resolve().parent
W, M, GAP = 1920, 64, 24
INK, MUTED, GREEN, BLUE, AMBER, RED, PURPLE = '#18382e', '#61756c', '#247950', '#316bb5', '#a66a19', '#b44f45', '#7960a4'


def esc(s):
    return escape(str(s), quote=True)


class Diagram:
    def __init__(self, name, title, subtitle, mode, description):
        self.name = name
        self.panels, self.nodes, self.edges = [], [], []
        self.ids = set()
        self.boxes = {}
        self.title = title
        self.description = description
        self.text(M, 63, 'CURRENT / EV CHARGING PLATFORM', 15, GREEN, weight=700, spacing=2)
        self.text(M, 128, title, 48, INK, weight=600)
        self.text(M, 169, subtitle, 20, MUTED)
        self.pill(1510, 40, mode, 346, GREEN if name == 'real-time-flow' else BLUE)

    def text(self, x, y, value, size=18, color=MUTED, weight=400, anchor='start', spacing=0):
        self.nodes.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{weight}" text-anchor="{anchor}" letter-spacing="{spacing}">{esc(value)}</text>')

    def pill(self, x, y, value, width, color=GREEN):
        self.nodes.append(f'<rect x="{x}" y="{y}" width="{width}" height="38" rx="19" fill="{color}" fill-opacity=".08" stroke="{color}" stroke-opacity=".25"/>')
        self.text(x+width/2, y+25, value, 14, color, 700, 'middle', 1)

    def heading(self, y, num, title, subtitle=''):
        self.text(M, y, num, 15, GREEN, 700, spacing=1)
        self.text(M+53, y+1, title, 30, INK, 600)
        if subtitle:
            self.text(M+53, y+33, subtitle, 18, MUTED)
        return y+64

    def wrap(self, value, width, size):
        return textwrap.wrap(str(value), width=max(8, int(width/(size*.57))), break_long_words=False, break_on_hyphens=False) or ['']

    def card(self, id, x, y, w, title, body, color=GREEN, tag='', dashed=False, min_h=0, size=18):
        if id in self.ids:
            raise ValueError(f'duplicate id {id}')
        self.ids.add(id)
        content = body if isinstance(body, list) else [body]
        titles = self.wrap(title, w-48, 23)
        rows = []
        for index, paragraph in enumerate(content):
            rows.extend(self.wrap(paragraph, w-48, size))
            if index < len(content)-1:
                rows.append(None)
        line_h = size*1.42
        body_y = y+36+len(titles)*29+(30 if tag else 4)
        height = max(min_h, body_y-y + len(rows)*line_h + 17)
        dash=' stroke-dasharray="7 5"' if dashed else ''
        parts=[f'<g id="{esc(id)}" data-card="true" data-x="{x}" data-y="{y}" data-w="{w}" data-h="{height}">',
               f'<title>{esc(title)}</title>',
               f'<rect x="{x}" y="{y}" width="{w}" height="{height}" rx="14" fill="white" stroke="{color}" stroke-opacity=".32"{dash}/>',
               f'<rect x="{x+1}" y="{y+15}" width="4" height="{height-30}" rx="2" fill="{color}"/>']
        for i,line in enumerate(titles):
            parts.append(f'<text x="{x+24}" y="{y+37+i*29}" font-size="23" fill="{INK}" font-weight="600">{esc(line)}</text>')
        if tag:
            parts.append(f'<text x="{x+24}" y="{body_y-23}" font-size="12" fill="{color}" font-weight="700" letter-spacing="1">{esc(tag)}</text>')
        for i,line in enumerate(rows):
            if line is not None:
                parts.append(f'<text x="{x+24}" y="{body_y+i*line_h}" font-size="{size}" fill="{MUTED}">{esc(line)}</text>')
        parts.append('</g>')
        self.nodes.append('\n'.join(parts))
        self.boxes[id]=(x,y,w,height)
        return height

    def panel(self,x,y,w,h,label,color=GREEN):
        self.panels.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="20" fill="{color}" fill-opacity=".035" stroke="{color}" stroke-opacity=".15"/>')
        self.text(x+24,y+40,label,15,color,700,spacing=1.2)

    def edge(self, points, color=GREEN, dashed=False, label=None, lx=None, ly=None):
        dash=' stroke-dasharray="8 6"' if dashed else ''
        coordinates=' '.join(f'{x},{y}' for x,y in points)
        self.edges.append(f'<polyline points="{coordinates}" fill="none" stroke="#f6f8f5" stroke-width="9" stroke-linejoin="round"/>')
        self.edges.append(f'<polyline points="{coordinates}" fill="none" stroke="{color}" stroke-width="2.5" stroke-linejoin="round" marker-end="url(#arrow-{color[1:]})"{dash}/>')
        if label:
            self.text(lx,ly,label,14,color,600,anchor='middle')

    def grid(self,y,items,cols=3,gap=24):
        width=(W-2*M-(cols-1)*gap)/cols
        for start in range(0,len(items),cols):
            heights=[]
            for c,item in enumerate(items[start:start+cols]):
                id,title,body,*opts=item
                color=opts[0] if opts else GREEN
                tag=opts[1] if len(opts)>1 else ''
                dashed=opts[2] if len(opts)>2 else False
                heights.append(self.card(id,M+c*(width+gap),y,width,title,body,color,tag,dashed))
            y+=max(heights)+gap
        return y

    def journey(self,y,steps,color):
        width=(W-2*M-4*GAP)/5
        top=y
        for row in range(2):
            boxes=[]
            for col,(title,body) in enumerate(steps[row*5:row*5+5]):
                num=row*5+col+1
                id=f'step-{num}'
                h=self.card(id,M+col*(width+GAP),y,width,title,body,color,tag=f'STEP {num:02}')
                boxes.append((M+col*(width+GAP),y,width,h))
            for left,right in zip(boxes,boxes[1:]):
                self.edge([(left[0]+left[2],y+60),(right[0],y+60)],color)
            new_y=y+max(b[3] for b in boxes)+64
            if row==0:
                last=boxes[-1]
                self.edge([(last[0]+width/2,last[1]+last[3]),(last[0]+width/2,new_y-30),(M+width/2,new_y-30),(M+width/2,new_y)],color)
            y=new_y
        return y-8

    def footer(self,y,caption):
        self.panels.append(f'<path d="M{M} {y} H{W-M}" stroke="#d5e0d7"/>')
        self.text(M,y+36,caption,16,MUTED)
        self.text(W-M,y+36,'Source: EV-Charging-Platform-Development-Roadmap.md',15,MUTED,anchor='end')
        height=int(y+80)
        markers=''.join(f'<marker id="arrow-{c[1:]}" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M0 0 L9 4.5 L0 9 Z" fill="{c}"/></marker>' for c in [GREEN,BLUE,AMBER,RED,PURPLE])
        svg=f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{height}" viewBox="0 0 {W} {height}" role="img" aria-labelledby="diagram-title diagram-description">
<title id="diagram-title">{esc(self.title)}</title>
<desc id="diagram-description">{esc(self.description)}</desc>
<defs>{markers}</defs>
<rect width="{W}" height="{height}" fill="#f6f8f5"/>
<g font-family="Arial, Helvetica, sans-serif">{''.join(self.panels)}{''.join(self.edges)}{''.join(self.nodes)}</g>
</svg>'''
        (HERE/f'{self.name}.svg').write_text(svg,encoding='utf-8')
        print(f'{self.name}.svg: {W} × {height}; {len(self.ids)} labelled component/step cards')


def real_time():
    d=Diagram('real-time-flow','Live charging / target user flow',
        'End-to-end AC public charging • UK / EU • Driver, station, cloud and operator responsibilities',
        'TARGET DESIGN · NOT DEPLOYED',
        'Target live EV charging journey and full roadmap component map. Numbered steps show authorisation, local safety, OCPP metering and settlement. Supporting panels cover hardware, firmware, backend modules, applications, data, operations, assurance, exceptions and future options. This is a functional system design, not an electrical wiring drawing or compliance approval.')
    d.text(M,215,'READING KEY',13,MUTED,700,spacing=1)
    d.text(210,215,'Green arrows: charging / control     Blue: telemetry / observation     Amber: external or conditional     Dashed cards: optional / future',17,MUTED)
    d.text(M,244,'Red: refusal / failure     Purple: identity / assurance     All live-system components below describe the target design.',16,MUTED)
    y=d.heading(298,'01','The driver journey','Follow 01–05 across the first row, then 06–10 across the second. A cloud request always remains subject to local EVSE safety.')
    y=d.journey(y,[
        ('Connect & select',['Plug into Type 2. Choose QR guest web, app, RFID or contactless.']),
        ('Check & agree',['CSMS checks location, connector availability and the displayed energy tariff.']),
        ('Authorise',['Hosted payment provider preauthorises a hold, or roaming/RFID policy validates a token.']),
        ('Request start',['CSMS may send RemoteStartTransaction. Station accepts or rejects the request.']),
        ('Local safety gate',['EVSE checks CP/PP, protection, temperature, locking and contactor feedback.']),
        ('Open transaction',['Station sends StartTransaction; CSMS saves tariff snapshot and returns transaction ID.']),
        ('Charge & observe',['Vehicle receives energy. MeterValues drives the session; MQTT supplies diagnostics.']),
        ('End charging',['Driver or vehicle ends energy delivery. RemoteStopTransaction may be used.']),
        ('Validate the bill',['StopTransaction provides final meter data. CSMS reconciles energy and agreed tariff.']),
        ('Settle & inform',['Capture final cost, release unused hold and issue VAT receipt/history or roaming CDR.']),
    ],GREEN)
    y=d.heading(y+20,'02','Who does what / connected system','Arrows below connect the physical gateway, cloud services and the user/provider interfaces. Panel names map to roadmap sections.')
    start=y; cols=[64,680,1296]; cw=552; inner=cw-48
    ly=start+72
    physical=[
        ('r-vehicle','Vehicle / Type 2 interface',['7.4 kW or 11/22 kW AC; IEC 61851 vehicle control and IEC 62196 connectors.'],GREEN,'ROADMAP §§1–4'),
        ('r-safety','EVSE controller / safety boundary',['OpenEVSE or emonEVSE starting point. Local CP, PP, PWM, socket locking, contactor feedback and earth-fault detection.','Electrical isolation and protection operate independently of cloud, app and MQTT.'],GREEN,'LOCAL AUTHORITY'),
        ('r-gateway','ESP32 networking gateway',['RAPI serial link to the controller. OCPP 1.6J over WSS/TLS for transactions; MQTT/TLS for diagnostics.'],GREEN,'UART / NETWORK BRIDGE'),
        ('r-hardware','Physical station components',['Type 2 socket; contactor; energy meter; RCD / RDC-DD; temperature sensors.','RFID reader; contactless terminal; display / LED; 4G modem; Ethernet module; Wi-Fi.','Outdoor enclosure and surge protection. Meter communication: Modbus RTU/TCP, RS485.'],GREEN,'FUNCTIONAL INVENTORY · NOT A WIRING DESIGN'),
        ('r-firmware','Embedded runtime & recovery',['C/C++; FreeRTOS; ESP-IDF / Arduino; PlatformIO; Ubuntu development / VS Code.','UART, SPI, I2C, RS485; NVS / LittleFS persistence; provisioning; watchdog; offline policy; reconnection.','Persistent transaction records and signed OTA with rollback.'],GREEN,'ROADMAP §5'),
    ]
    py=ly
    for id,title,body,c,tag in physical:
        h=d.card(id,cols[0]+24,py,inner,title,body,c,tag);py+=h+22
    cy=ly
    cloud=[
        ('r-ocpp','OCPP gateway',['Node.js / TypeScript. BootNotification, Heartbeat, StatusNotification, Authorize.','StartTransaction, MeterValues, StopTransaction. Commands listed in section 07 below.'],GREEN,'CHARGER ↔ CSMS'),
        ('r-mqtt','MQTT broker & diagnostics',['EMQX or Mosquitto. QoS; Last Will; retained state; per-device ACLs; TLS; reconnection.','Topics: status, telemetry, temperature, fault, heartbeat, diagnostics. Never the billing source.'],BLUE,'GATEWAY → BROKER → TELEMETRY MODULE'),
        ('r-backend','Modular CSMS / NestJS',['Device management: registration, provisioning, configuration, certificates, firmware.','Sessions: authorisation, remote start/stop, readings, reconciliation.','Payments & tariffs: holds, capture, VAT, receipts, refunds, tariff snapshots.','Location & availability: sites, connectors, maps, public status.','Customers & operators: drivers, RFID, organisations, RBAC.','Roaming: OCPI, partner tokens, sessions, CDRs.','Monitoring: heartbeat, faults, diagnostics, uptime.','Commercial reporting: energy, revenue, utilisation, site-owner settlement.'],GREEN,'8 CLOUD MODULES · ROADMAP §6'),
        ('r-auth','Identity / secure access',['Keycloak or managed identity. Operator roles and tenant separation; device certificates / credentials; audit history.'],PURPLE,'CROSS-CUTTING SECURITY'),
    ]
    for id,title,body,c,tag in cloud:
        h=d.card(id,cols[1]+24,cy,inner,title,body,c,tag);cy+=h+22
    uy=ly
    consumers=[
        ('r-driver','Driver interfaces',['Next.js guest charging: discover, tariff agreement, QR and ad-hoc checkout without mandatory app install.','Flutter / Dart for iOS and Android: map, availability, QR, start/stop, live consumption, history and receipts.'],GREEN,'HTTPS / REST'),
        ('r-operator','Next.js administration',['Operators, technicians, support and site owners. Live network dashboard, diagnostics, tariffs, firmware rollouts, permissions, exports, reconciliation and audit.'],GREEN,'OPERATIONS / WEB'),
        ('r-payment','Real payment ecosystem',['Hosted gateway and unattended contactless terminal provider; preauthorisation, capture, release, refunds and receipts.','Provider webhook confirmation, duplicate-event handling and interrupted-settlement reconciliation.'],AMBER,'EXTERNAL PROVIDERS'),
        ('r-roaming','Roaming & public information',['OCPI 2.2.1 partner APIs: tokens, sessions, tariffs, locations, availability and CDRs.','Public status feed and third-party roaming provider integration.'],AMBER,'CSMS ↔ ROAMING PARTNERS'),
        ('r-support','Customer support & site operation',['Staffed customer helpline, fault response, site configuration and operational incident handling.','Hardware qualification, installation and real-EV checks remain specialist workstreams.'],AMBER,'OPERATIONAL SERVICE'),
    ]
    for id,title,body,c,tag in consumers:
        h=d.card(id,cols[2]+24,uy,inner,title,body,c,tag);uy+=h+22
    bottom=max(py,cy,uy)
    for x,label,c in zip(cols,['PHYSICAL EVSE / EMBEDDED','CLOUD MANAGEMENT PLATFORM','PEOPLE / APPLICATIONS / PARTNERS'],[GREEN,GREEN,BLUE]):
        d.panel(x,start,cw,bottom-start+2,label,c)
    # Controller-to-gateway path is kept in the inter-card gutter.
    a=d.boxes['r-vehicle'];b=d.boxes['r-safety'];d.edge([(a[0]+a[2]/2,a[1]+a[3]),(b[0]+b[2]/2,b[1])],GREEN)
    a=d.boxes['r-safety'];b=d.boxes['r-gateway'];d.edge([(a[0]+a[2]/2,a[1]+a[3]),(b[0]+b[2]/2,b[1])],GREEN)
    a=d.boxes['r-gateway'];b=d.boxes['r-ocpp'];d.edge([(a[0]+a[2],a[1]+65),(642,a[1]+65),(642,b[1]+80),(b[0],b[1]+80)],GREEN)
    b=d.boxes['r-mqtt'];d.edge([(a[0]+a[2],a[1]+105),(658,a[1]+105),(658,b[1]+80),(b[0],b[1]+80)],BLUE)
    a=d.boxes['r-ocpp'];b=d.boxes['r-backend'];d.edge([(a[0]+a[2],a[1]+60),(1252,a[1]+60),(1252,b[1]+60),(b[0]+b[2],b[1]+60)],GREEN)
    a=d.boxes['r-mqtt'];b=d.boxes['r-backend'];d.edge([(a[0],a[1]+75),(672,a[1]+75),(672,b[1]+100),(b[0],b[1]+100)],BLUE)
    for target,offset,c in [('r-driver',80,GREEN),('r-payment',135,AMBER),('r-roaming',190,AMBER)]:
        a=d.boxes['r-backend'];b=d.boxes[target];d.edge([(a[0]+a[2],a[1]+offset),(1270,a[1]+offset),(1270,b[1]+70),(b[0],b[1]+70)],c)
    y=d.heading(bottom+70,'03','Exceptions / safe recovery','These are required live-system behaviours. Their exact policies depend on selected hardware, provider and deployment market.')
    y=d.grid(y,[
        ('r-denied','Authorisation or start rejected',['At steps 03–05: explain refusal; do not energise. If a hold exists and charging fails, release it / refund as appropriate.'],RED),
        ('r-offline','Network / power / hardware fault',['Local safety governs shutdown or permitted offline operation. Preserve transaction and meter records, reconnect and reconcile. OTA failure must roll back.'],RED),
        ('r-retry','Duplicate / late financial events',['Idempotent commands and webhooks; immutable tariff; validated meters. Reconcile delayed provider callbacks, restarts and interrupted settlements.'],AMBER),
    ])
    y=d.heading(y+30,'04','Data & state','Persistent charging and financial records sit beneath the CSMS modules; protocol traffic and diagnostics have distinct authority.')
    y=d.grid(y,[
        ('r-db','CSMS ↔ PostgreSQL + PostGIS',['Organisation → charging site → charge point → connector → charging session.','Customer token + tariff → session; session → meter readings + payment / CDR records.'],GREEN),
        ('r-records','Supporting records',['Device certificates; configuration; firmware versions; audit logs; fault events; roaming partners; payment reconciliation.','Immutable tariff snapshots, idempotency keys and traceable decimal / integer-minor-unit billing.'],GREEN),
        ('r-cache','Cache & local state',['Redis for cloud caching where justified. NVS / LittleFS for device recovery.','Simplified EVSE lifecycle: disconnected → connected → ready → charging → stop / unplug; any active state may enter fault.'],BLUE),
    ])
    y=d.heading(y+30,'05','Deployment, assurance & launch requirements','Cross-cutting work from the roadmap surrounds every component; inclusion here is not a claim of current implementation or certification.')
    y=d.grid(y,[
        ('r-infra','Cloud infrastructure',['AWS or Azure; Ubuntu hosts; Docker; Terraform. Prometheus / Grafana for monitoring. GitHub Actions for CI/CD.','Network security, availability, backup / recovery and operational visibility.'],BLUE),
        ('r-regulatory','Market / product review',['UK Public Charge Point Regulations 2023; EU AFIR. Price transparency, ad-hoc/contactless payments, roaming, open data, status freshness and customer support.','CE / applicable LVD, EMC, RED; GDPR / payment security; MID and Eichrecht where applicable. Verify deployment scope with specialists.'],AMBER),
        ('r-quality','Quality gates',['Unit → API / OCPP / MQTT → end-to-end → hardware-in-the-loop → real EV.','Failure, offline, power-loss, meter, OTA, certificate, concurrency, tariff and payment-recovery checks; virtual fleet performance testing.'],PURPLE),
    ])
    y=d.grid(y,[
        ('r-tests-1','Embedded / protocol / contracts',['Unity, PlatformIO; EVSE test equipment; Python / pytest; OCA test tooling and charger simulators.','Python Paho / MQTT Explorer; Postman; Pact / JSON Schema; Playwright API and web tests.'],PURPLE),
        ('r-tests-2','Apps / resilience / reporting',['Flutter integration_test and Patrol. k6 / Gatling for load; Toxiproxy / Linux netem for network resilience.','OWASP ZAP / Trivy for security; Allure for reporting; GitHub Actions for continuous checks.'],PURPLE),
        ('r-delivery','Engineering workstreams',['Architecture, electrical hardware, embedded, backend/OCPP, Flutter, Next.js, DevOps/cloud, QA, product/business analysis and compliance specialists.','Parallel 16-week controlled-pilot plan; hardware approval and provider onboarding are external dependencies.'],AMBER),
    ])
    y=d.heading(y+30,'06','Technology decisions & later scope','These are alternatives or future capabilities from the roadmap, not additional services that must all run together.')
    y=d.grid(y,[
        ('r-versions','Version / scale options',['OCPP 1.6J first. OCPP 2.0.1 is a separate evaluation; ISO 15118 / Plug & Charge is future scope.','Go services only when measured throughput needs justify them. AC pilot first; DC is a separate product decision.'],AMBER,'OPTIONAL / FUTURE',True),
        ('r-reuse','Reuse / licensing evaluation',['OpenEVSE, emonEVSE / OpenEnergyMonitor; MicroOcpp; ESP-IDF; EVerest alternative stack.','Compare SteVe, CitrineOS and the Ballerina ecosystem for fit. Review firmware GPLv3 obligations and third-party licences before distribution.'],AMBER,'CANDIDATES · NOT ALL SELECTED',True),
        ('r-decisions','Commercial inputs still open',['Power rating; hardware strategy; proof-of-concept / pilot / certification target; station scale.','UK / target EU countries; budget; team; business model; cloud / payment / roaming provider choices.'],AMBER,'ROADMAP §19',True),
    ])
    y=d.heading(y+30,'07','Target remote operations','The cloud can request an operation; the station still enforces local electrical limits and supported protocol behaviour.')
    y=d.grid(y,[
        ('r-commands-1','Session & power commands',['RemoteStartTransaction; RemoteStopTransaction; SetChargingProfile.'],GREEN),
        ('r-commands-2','Configuration & firmware',['Reset; ChangeConfiguration; UpdateFirmware.'],GREEN),
        ('r-commands-3','Diagnostics & connector',['GetDiagnostics; UnlockConnector.','Live provider receipts / refunds and roaming CDRs complete the operational lifecycle.'],GREEN),
    ])
    d.footer(y+20,'Target system • Roadmap-based functional flow • No physical or commercial deployment is implied')


def simulation():
    d=Diagram('simulation-flow','Simulation / current working flow',
        'One virtual EVSE-001 • Connector 1 • Actual HTTP, OCPP and MQTT interfaces • Simulated money and energy',
        'IMPLEMENTED PILOT SUBSET',
        'Current implementation: a Node.js virtual station calls a NestJS backend over HTTP and OCPP 1.6J WebSocket, publishes MQTT diagnostics and completes a simulated paid transaction. A read-only Next.js dashboard polls through its server proxy. Panels distinguish native Docker configuration, embedded local preview and isolated Cucumber/Playwright E2E runs from unimplemented roadmap components.')
    d.text(M,215,'READING KEY',13,MUTED,700,spacing=1)
    d.text(210,215,'Green: implemented     Blue: observation / diagnostics     Amber: supplied configuration or limit     Dashed: roadmap-only / absent',17,MUTED)
    d.text(M,244,'Red: refusal / failure     Purple: test evidence     Numbered steps are scripted; dashboard updates are periodic HTTP reads.',16,MUTED)
    y=d.heading(298,'01','What runs when you start the simulator','The simulator acts as the station and test driver. There is no physical energy delivery, payment checkout or browser start/stop control.')
    y=d.journey(y,[
        ('Connect & boot',['Basic station credential + ocpp1.6. BootNotification, Heartbeat, Available status.']),
        ('Create demo hold',['POST /api/demo/authorisations with API key and Idempotency-Key. Request: 2000 pence.']),
        ('Validate token',['OCPP Authorize checks the issued idTag and the unexpired simulated authorisation.']),
        ('Start transaction',['StartTransaction: connector 1, token, timestamp and meterStart 100000 Wh. CSMS returns ID.']),
        ('Send MeterValues',['Each 2s step: 100500 → 101000 → 101500 Wh, interleaved with diagnostics (06).']),
        ('Publish diagnostics',['MQTT QoS 1: power, energy, temperature and firmware. Repeat 05–06 three times.']),
        ('Stop & replay',['StopTransaction ends at 101500 Wh. Repeat the exact stop message ID to test safe replay.']),
        ('Record demo capture',['1500 Wh × 45p/kWh → 68p, rounded half-up. Capture is a database state change.']),
        ('Restore availability',['StatusNotification: Available; publish power 0, then disconnect. No physical safety control.']),
        ('Observe the result',['Browser refreshes every five seconds: session, 1.50 kWh, £0.68 simulated revenue.']),
    ],GREEN)
    y=d.heading(y+18,'02','Running components & their connections','The two outbound station channels have different jobs. Only OCPP session/meter records feed billing.')
    start=y;cols=[64,680,1296];cw=552;inner=cw-48
    left=[
        ('s-cli','Simulator / test driver',['npm run simulate','Node.js / TypeScript script in simulators/ocpp-charger. Virtual EVSE-001, connector 1; no EV, ESP32 or contactor.'],GREEN,'SIMULATED DEVICE + DRIVER'),
        ('s-ocpp-client','OCPP WebSocket client',['ws://127.0.0.1:3001/ocpp/EVSE-001','Basic credentials + ocpp1.6. Sends CALLs, correlates replies, repeats final stop.'],GREEN,'STATION → BACKEND'),
        ('s-http-client','Demo authorisation client',['HTTP API key stays in the simulator environment. POST creates a hold and single-use token.','This script replaces guest selection, real checkout and a real payment provider.'],GREEN,'HTTP / SIMULATED PAYMENT'),
        ('s-mqtt-client','MQTT device publisher',['mqtt://127.0.0.1:1883','evse/UK/EVSE-001/telemetry at QoS 1. Configures a retained offline Last Will on /status; backend consumes /telemetry only.'],BLUE,'DIAGNOSTICS ONLY'),
    ]
    ly=start+72
    for id,title,body,c,tag in left:
        h=d.card(id,cols[0]+24,ly,inner,title,body,c,tag);ly+=h+22
    middle=[
        ('s-server','NestJS CSMS / OCPP adapter',['HTTP + WebSocket on 127.0.0.1:3001. Single configured station; duplicate live sockets refused.','Seven incoming actions: BootNotification, Heartbeat, StatusNotification, Authorize, StartTransaction, MeterValues, StopTransaction.'],GREEN,'BACKEND / OCPP GATEWAY'),
        ('s-domain','Session / tariff / payment domain',['One seeded tariff: pilot-ac, GBP 45p/kWh. Snapshot on authorisation, copied to session.','One outstanding hold and one active connector session; station mutations use a transaction / row lock.','Integer Wh + integer pence; BigInt half-up rounding. Holds, validation refusals and review states are simulation logic.'],GREEN,'PLATFORM CLASS / MODULAR BACKEND'),
        ('s-broker','MQTT broker → subscriber',['Preview/E2E: Aedes broker. Docker configuration: Mosquitto.','Backend validates shape and station identity, stores the latest telemetry and receive timestamp. No session or capture is created from MQTT.'],BLUE,'BROKER + TELEMETRY INGESTION'),
        ('s-data','PostgreSQL-compatible data',['chargers; tariffs; payments; sessions; meter_readings; ocpp_messages.','Successful request + reply and business writes commit together. Replay uses persisted responses; failures roll back and may be retried.','Stored simulation payments are not bank authorisations, captures, receipts or refunds.'],GREEN,'ACTUAL SCHEMA / 6 TABLES'),
    ]
    cy=start+72
    for id,title,body,c,tag in middle:
        h=d.card(id,cols[1]+24,cy,inner,title,body,c,tag);cy+=h+22
    right=[
        ('s-browser','Read-only operator dashboard',['http://localhost:3000','Next.js / React: charger status, active sessions, energy, tariff and latest-100-session simulated revenue.','No user login, guest checkout or browser start/stop buttons in this version.'],BLUE,'BROWSER / OBSERVATION'),
        ('s-proxy','Next.js server-side proxy',['Browser GET /api/platform/overview → server GET /api/overview. Server forwards X-API-Key; browser does not receive the key.','Only overview is allowlisted. Backend failures become HTTP 503; existing snapshots remain visible and polling recovers.'],BLUE,'HTTP POLLING / EVERY 5 SECONDS'),
        ('s-health','Availability & freshness',['GET /health checks database readiness. Charger online if successful OCPP activity was within 180 seconds.','Power is displayed only for received telemetry under 30 seconds old. MQTT /status Last Will is not used for online calculation.'],BLUE,'CURRENT SEMANTICS'),
        ('s-observer','Human or BDD observer',['Developer sees the dashboard. Cucumber drives HTTP/OCPP/MQTT; Playwright observes the same UI.','A native PostgreSQL/Mosquitto Docker smoke run remains unverified on this development machine.'],AMBER,'EVIDENCE / LIMITS'),
    ]
    uy=start+72
    for id,title,body,c,tag in right:
        h=d.card(id,cols[2]+24,uy,inner,title,body,c,tag);uy+=h+22
    bottom=max(ly,cy,uy)
    for x,label,c in zip(cols,['SCRIPTED STATION / TEST DRIVER','ACTUAL BACKEND / DATA','ACTUAL WEB / OBSERVATION'],[GREEN,GREEN,BLUE]):d.panel(x,start,cw,bottom-start+2,label,c)
    a=d.boxes['s-ocpp-client'];b=d.boxes['s-server'];d.edge([(a[0]+a[2],a[1]+80),(642,a[1]+80),(642,b[1]+80),(b[0],b[1]+80)],GREEN)
    a=d.boxes['s-http-client'];b=d.boxes['s-domain'];d.edge([(a[0]+a[2],a[1]+80),(658,a[1]+80),(658,b[1]+80),(b[0],b[1]+80)],GREEN)
    a=d.boxes['s-mqtt-client'];b=d.boxes['s-broker'];d.edge([(a[0]+a[2],a[1]+80),(642,a[1]+80),(642,b[1]+80),(b[0],b[1]+80)],BLUE)
    # Viewer initiates the poll; the proxy initiates the authenticated upstream read.
    a=d.boxes['s-browser'];b=d.boxes['s-proxy'];d.edge([(a[0]+a[2]/2,a[1]+a[3]),(b[0]+b[2]/2,b[1])],BLUE)
    a=d.boxes['s-proxy'];b=d.boxes['s-server'];d.edge([(a[0],a[1]+80),(1268,a[1]+80),(1268,b[1]+120),(b[0]+b[2],b[1]+120)],BLUE)
    for source in ['s-domain','s-broker']:
        a=d.boxes[source];b=d.boxes['s-data'];xx=672 if source=='s-domain' else 1250;side=a[0] if xx==672 else a[0]+a[2]
        target=b[0] if xx==672 else b[0]+b[2]
        d.edge([(side,a[1]+100),(xx,a[1]+100),(xx,b[1]+90),(target,b[1]+90)],GREEN if source=='s-domain' else BLUE)
    y=d.heading(bottom+70,'03','Three ways the same application is exercised','The native database adapter and the embedded preview/test adapters share the platform SQL contract; their operational guarantees differ.')
    y=d.grid(y,[
        ('s-compose','Supplied local Docker route',['docker compose up -d --wait','PostgreSQL 17 + persistent volume on :5432; Mosquitto 2 on :1883. npm run dev:backend and npm run dev:web start app services.','Configuration supplied; Docker was not installed here, so this native stack has not been smoke-tested.'],AMBER,'CONFIGURED / NATIVE STACK'),
        ('s-preview','Current embedded preview',['PGlite in-memory PostgreSQL engine + Aedes broker; actual NestJS backend + actual Next.js UI.','The launched preview used a temporary /tmp launcher. Data resets when it stops; this is not a versioned production launcher.'],GREEN,'LOCAL PREVIEW / NO DOCKER'),
        ('s-e2e','Isolated automated E2E route',['e2e/ uses its own PGlite, Aedes and NestJS on ephemeral ports; isolated Next.js production copy.','Cucumber Gherkin + Playwright Chromium/Chrome. Per-scenario reset; no changes to the preview database.','127 scenarios / 671 steps passed when diagrams were authored.'],PURPLE,'AUTOMATED / REPEATABLE'),
    ])
    y=d.heading(y+30,'04','Implemented exception and recovery flows','These are the current product behaviours and test boundaries, rather than the full target hardware/payment recovery design.')
    y=d.grid(y,[
        ('s-errors','Refuse invalid requests',['HTTP: missing / wrong key → 401; invalid body / idempotency key → 400; unknown, stale, unavailable or allocated station → 409.','OCPP: unsupported action or malformed payload → CALLERROR. Invalid credentials/protocol → 401; second live socket → 409.'],RED),
        ('s-integrity','Protect energy & settlement',['Bad / decreasing / stale / phase-only / conflicting meter readings are rejected. Failed meter batches roll back.','Same successful OCPP ID + same payload replays once. Changed payload under that ID is rejected; tariff changes do not reprice an agreed session.'],GREEN),
        ('s-failure','Expose failures & retry safely',['Cost above hold → requires_review, with no captured amount. Unused expired holds release lazily; active sessions remain reserved.','Reconnect/backend restart retains DB state while the database lives. An injected SQL failure rolls back; failed CALL may retry.'],RED),
    ])
    y=d.grid(y,[
        ('s-mqtt-ignore','Ignore bad diagnostics',['Invalid JSON, oversized payload, incorrect station/topic or invalid values are ignored. Diagnostics cannot create sessions or bill energy.'],BLUE),
        ('s-web-error','Explain dashboard outage',['Initial backend outage shows an error. Later failure preserves the last successful snapshot. Five-second polling clears the error after recovery.'],BLUE),
        ('s-evidence','Runnable checks / artifacts',['npm test: backend integration tests. npm run test:e2e:api: service/protocol scenarios.','npm run test:e2e:headed -- --tags @demo: visible charging flow. HTML/JSON, screenshots and Playwright traces under e2e/artifacts. GitHub Actions builds/tests and uploads artifacts.'],PURPLE),
    ])
    y=d.heading(y+30,'05','Roadmap components outside this simulation','Dashed cards are the full live-system component families to add or evaluate. They are deliberately absent from the current running path.')
    y=d.grid(y,[
        ('s-planned-hardware','Physical EVSE & electrical components',['Real EV; Type 2 socket; EVSE controller; ESP32; contactor; meter; RCD / RDC-DD; temperature sensors.','RFID reader; contactless terminal; display / LED; Ethernet module; Wi-Fi / 4G modem; enclosure; surge protection.','IEC 61851 / IEC 62196; CP, PP, PWM, locking, feedback, earth-fault checks; Modbus RTU/TCP.'],AMBER,'ROADMAP §§1–5 · NOT IMPLEMENTED',True),
        ('s-planned-embedded','Embedded stack & device recovery',['OpenEVSE / emonEVSE, RAPI; C/C++, FreeRTOS, ESP-IDF / Arduino, PlatformIO, Ubuntu / VS Code.','UART, SPI, I2C, RS485; NVS / LittleFS; provisioning, watchdog, offline transaction storage; signed OTA / rollback.','MicroOcpp and EVerest are evaluation options. Review firmware licensing before reuse.'],AMBER,'ROADMAP §§4–5 · NOT IMPLEMENTED',True),
        ('s-planned-user','Driver apps & real commerce',['Next.js guest charging / QR / ad-hoc checkout; Flutter / Dart Android/iOS map, session control, receipts and history.','Hosted gateway and unattended terminal provider; card holds, webhooks, capture/release, VAT, refunds and reconciliation.','OCPI 2.2.1, roaming partners, tokens, locations, sessions, tariffs and CDRs.'],AMBER,'ROADMAP §§6, 9–11 · NOT IMPLEMENTED',True),
    ])
    y=d.grid(y,[
        ('s-planned-modules','Full CSMS & data model',['Device provisioning/certificates/configuration/firmware; remote control/reconciliation; multi-site availability; customer/operator RBAC; roaming; advanced monitoring and commercial settlements.','Organisations, sites, separate connectors, customer tokens, payment/CDRs; certificates, config, firmware, audit, faults, partners and reconciliation records.'],AMBER,'BASIC SESSION/TARIFF/TELEMETRY SUBSET EXISTS',True),
        ('s-planned-operations','Production infrastructure & identity',['PostgreSQL + PostGIS, Redis, EMQX/Mosquitto production setup; Keycloak or managed identity.','WSS/TLS, device credentials/certificates, MQTT ACLs, tenant isolation and operator login. AWS/Azure, Ubuntu, Docker, Terraform, Prometheus/Grafana.','Docker configuration and GitHub Actions exist; the production stack is not deployed.'],AMBER,'ROADMAP §§6, 8, 14–15',True),
        ('s-planned-protocol','Remote commands / future versions',['RemoteStartTransaction; RemoteStopTransaction; Reset; ChangeConfiguration; UpdateFirmware; SetChargingProfile; GetDiagnostics; UnlockConnector.','OCPP 2.0.1, ISO 15118 / Plug & Charge and Go services are later/evaluation options. SteVe, CitrineOS and Ballerina remain reuse candidates.'],AMBER,'CURRENT GATEWAY RECEIVES 7 ACTIONS ONLY',True),
    ])
    y=d.grid(y,[
        ('s-planned-quality','Additional assurance tools',['Unity/PlatformIO; EVSE equipment, Python/pytest, OCA tooling, Paho/MQTT Explorer; Postman; Pact/JSON Schema.','Flutter integration_test / Patrol; k6/Gatling; Toxiproxy/Linux netem; OWASP ZAP/Trivy; Allure.','Current suite uses Node tests, Cucumber, Playwright and GitHub Actions. No hardware-in-loop or real-EV qualification.'],AMBER,'ROADMAP §14 · FOLLOW-ON COVERAGE',True),
        ('s-planned-launch','Compliance & operational service',['UK regulations / EU AFIR; price/payment/roaming/public-data requirements and support helpline.','CE / applicable LVD, EMC, RED; GDPR/payment security; MID/Eichrecht as applicable. Electrical specialist, lab, physical installation and operational support.','The simulation is not a certified public charge point.'],AMBER,'ROADMAP §§3, 13–16',True),
        ('s-planned-decisions','Commercial / delivery decisions',['Power rating, hardware strategy, pilot/certification deliverable, station scale, markets, budget, team and business model remain open.','Parallel hardware, embedded, backend, web/mobile, DevOps, QA, product and compliance workstreams are needed for the controlled-pilot plan.'],AMBER,'ROADMAP §§13, 16, 19–20',True),
    ])
    d.footer(y+20,'Implementation snapshot • Scripted energy and simulated payments • Live target is shown separately in real-time-flow.svg')


if __name__ == '__main__':
    real_time()
    simulation()
