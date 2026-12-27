const { Given, When, Then } = require("@cucumber/cucumber");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { until } = require("../support/environment.cjs");
const { WebSocket } = require("ws");

Given("a clean charging platform", async function () {
  assert.equal((await fetch(`${this.env.base}/health`)).status, 200);
});
Given("the charger connects using valid credentials", async function () {
  assert.equal((await this.connect()).status, 101);
});
Given("an available charger", async function () {
  await this.available();
});
When("the charger sends a boot notification", async function () {
  await this.call("BootNotification", {
    chargePointVendor: "E2E",
    chargePointModel: "Virtual AC",
    firmwareVersion: "e2e-1",
  });
});
Then(
  "the boot is accepted with a heartbeat interval of {int} seconds",
  function (interval) {
    assert.equal(this.frame[0], 3);
    assert.equal(this.frame[2].status, "Accepted");
    assert.equal(this.frame[2].interval, interval);
  },
);
When("the charger sends a heartbeat", async function () {
  await this.call("Heartbeat", {});
});
Then("the reply contains a valid current time", function () {
  assert.equal(this.frame[0], 3);
  assert.ok(Number.isFinite(Date.parse(this.frame[2].currentTime)));
});
Then(
  /^the overview shows the charger as (online|offline)$/,
  async function (state) {
    assert.equal(
      (await this.overview()).chargers[0].online,
      state === "online",
    );
  },
);
When("connector {int} reports {string}", async function (connector, status) {
  await this.call("StatusNotification", {
    connectorId: connector,
    status,
    errorCode: status === "Faulted" ? "GroundFailure" : "NoError",
  });
});
Then("the overview shows connector status {string}", async function (status) {
  assert.equal((await this.overview()).chargers[0].status, status);
});
When(
  "the charger attempts a connection with {string}",
  async function (condition) {
    const options = {
      "wrong password": { password: "wrong" },
      "missing credentials": { noCredentials: true },
      "unknown station": { chargerId: "UNKNOWN" },
      "unsupported version": { protocol: "ocpp2.0.1" },
    };
    await this.connect(options[condition]);
  },
);
When("the charger attempts another valid connection", async function () {
  await this.connect();
});
Then("the WebSocket upgrade returns {int}", function (status) {
  assert.equal(this.handshake, status);
});
When("the charger sends a {string} WebSocket message", async function (kind) {
  const messages = {
    "invalid JSON": "{bad",
    binary: Buffer.from("{}"),
    object: "{}",
    "response frame": JSON.stringify([3, "id", {}]),
    "empty message id": JSON.stringify([2, "", "Heartbeat", {}]),
    "oversized frame": "x".repeat(66000),
  };
  assert.ok(Object.hasOwn(messages, kind));
  this.closeCode = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Socket did not close")),
      6000,
    );
    this.ws.once("close", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
    this.ws.send(messages[kind]);
  });
});
Then("the socket closes with code {int}", function (code) {
  assert.equal(this.closeCode, code);
});
When(
  "the charger sends OCPP {string} with payload:",
  async function (action, body) {
    const p = JSON.parse(body.replaceAll("$now", this.timestamp()));
    await this.call(action, p);
  },
);
Then("the OCPP request succeeds", function () {
  assert.equal(this.frame[0], 3, JSON.stringify(this.frame));
});
Then("the OCPP error is {string}", function (code) {
  assert.equal(this.frame[0], 4, JSON.stringify(this.frame));
  assert.equal(this.frame[2], code);
});
Then("there are {int} charging sessions", async function (count) {
  assert.equal((await this.overview()).sessions.length, count);
});
Then("there are {int} simulated payments", async function (count) {
  assert.equal(
    (await this.env.db.query("SELECT id FROM payments")).rows.length,
    count,
  );
});
Then("there are {int} stored meter readings", async function (count) {
  assert.equal(
    (await this.env.db.query("SELECT * FROM meter_readings")).rows.length,
    count,
  );
});
When("the charger disconnects and reconnects", async function () {
  await this.disconnect();
  await this.connect();
  assert.equal(this.handshake, 101);
});
When("the operator authorises a hold of {int} pence", async function (hold) {
  await this.authorise({ chargerId: "EVSE-001", holdPence: hold });
});
Given("a simulated hold of {int} pence", async function (hold) {
  const result = await this.authorise({
    chargerId: "EVSE-001",
    holdPence: hold,
  });
  assert.equal(result.status, 201, JSON.stringify(result.body));
});
Then("the HTTP response is {int}", function (status) {
  assert.equal(this.httpStatus, status, JSON.stringify(this.httpBody));
});
Then("the payment state is {string}", function (state) {
  assert.equal(this.payment.state, state);
});
When("the charger authorises the issued token", async function () {
  await this.call("Authorize", { idTag: this.payment.id_tag });
});
Then("the token is {string}", function (status) {
  assert.equal(this.frame[0], 3);
  assert.equal(this.frame[2].idTagInfo.status, status);
});
When(
  "the operator requests {string} with a {string} API key",
  async function (endpoint, key) {
    if (endpoint.endsWith("authorisations")) {
      await this.authorise(undefined, { key });
      return;
    }
    const response = await fetch(this.env.base + endpoint, {
      headers: key === "missing" ? {} : { "X-API-Key": "invalid" },
    });
    this.httpStatus = response.status;
    this.httpBody = await response.json();
  },
);
When("the operator submits an authorisation body:", async function (body) {
  await this.authorise(body);
});
When(
  "the operator submits an authorisation with a {string} idempotency key",
  async function (key) {
    await this.authorise(undefined, {
      idempotency: key === "missing" ? null : "x".repeat(101),
    });
  },
);
Given(
  "the charger's last contact was {int} seconds ago",
  async function (seconds) {
    await this.env.db.query("UPDATE chargers SET last_seen=$1", [
      new Date(Date.now() - seconds * 1000).toISOString(),
    ]);
  },
);
When(
  "the operator authorises a hold of {int} pence using key {string}",
  async function (hold, key) {
    const response = await this.authorise(
      { chargerId: "EVSE-001", holdPence: hold },
      { idempotency: key },
    );
    if (!this.originalPayment && response.status === 201) {
      this.originalPayment = response.body;
      this.originalAuthorisation = { hold, key };
    }
  },
);
When("the operator repeats that authorisation", async function () {
  await this.authorise(
    { chargerId: "EVSE-001", holdPence: this.originalAuthorisation.hold },
    { idempotency: this.originalAuthorisation.key },
  );
});
Then("the same payment is returned", function () {
  assert.equal(this.httpBody.id, this.originalPayment.id);
  assert.equal(this.httpBody.id_tag, this.originalPayment.id_tag);
});
When(
  "two drivers simultaneously request separate authorisations",
  async function () {
    const request = () =>
      fetch(`${this.env.base}/api/demo/authorisations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": this.env.config.apiKey,
          "Idempotency-Key": randomUUID(),
        },
        body: JSON.stringify({ chargerId: "EVSE-001", holdPence: 2000 }),
      });
    this.concurrentStatuses = (await Promise.all([request(), request()]))
      .map((r) => r.status)
      .sort();
  },
);
Then("exactly one authorisation succeeds and the other conflicts", function () {
  assert.deepEqual(this.concurrentStatuses, [201, 409]);
});
Given("the unused authorisation has expired", async function () {
  this.previousPaymentId = this.payment.id;
  await this.env.db.query(
    "UPDATE payments SET expires_at=now()-interval '1 minute' WHERE id=$1",
    [this.payment.id],
  );
});
Then("the previous payment state is {string}", async function (state) {
  assert.equal(
    (
      await this.env.db.query("SELECT state FROM payments WHERE id=$1", [
        this.previousPaymentId,
      ])
    ).rows[0].state,
    state,
  );
});
When("the charger requests a session with the issued token", async function () {
  this.pendingStart = {
    action: "StartTransaction",
    payload: this.startPayload(),
    id: randomUUID(),
  };
  await this.call(
    this.pendingStart.action,
    this.pendingStart.payload,
    this.pendingStart.id,
  );
});
When(
  "the charger requests a session without an authorised token",
  async function () {
    await this.call("StartTransaction", this.startPayload());
  },
);
Given("a charging session with a hold of {int} pence", async function (hold) {
  await this.start(hold);
});
When("the charger starts the authorised session", async function () {
  await this.start();
});
When(
  "the charger reports cumulative energy {string} in {string}",
  async function (value, unit) {
    await this.call("MeterValues", this.meterPayload(value, unit));
  },
);
When("the charger stops after delivering {int} Wh", async function (energy) {
  await this.stop(energy);
});
Then(
  "the session is completed with a cost of {int} pence",
  async function (cost) {
    const s = (await this.overview()).sessions[0];
    assert.ok(s.stopped_at);
    assert.equal(s.cost_pence, cost);
  },
);
Then(
  "the settlement is {string} for {int} pence",
  async function (state, cost) {
    const s = (await this.overview()).sessions[0];
    assert.equal(s.payment_state, state);
    assert.equal(s.captured_pence, cost);
  },
);
Then("the settlement is still authorised", async function () {
  const p = (
    await this.env.db.query(
      "SELECT * FROM payments ORDER BY created_at LIMIT 1",
    )
  ).rows[0];
  assert.equal(p.state, "authorised");
  assert.equal(p.captured_pence, null);
});
Given(
  "the current tariff changes to {int} pence per kWh",
  async function (rate) {
    await this.env.db.query(
      "UPDATE tariffs SET pence_per_kwh=$1 WHERE id='pilot-ac'",
      [rate],
    );
  },
);
Then("the session tariff is {int} pence per kWh", async function (rate) {
  assert.equal((await this.overview()).sessions[0].tariff_pence, rate);
});
When("the charger replays the original start message", async function () {
  await this.call(
    this.startRequest.action,
    this.startRequest.payload,
    this.startRequest.id,
  );
});
Then("the original transaction ID is returned", function () {
  assert.equal(this.frame[0], 3);
  assert.equal(this.frame[2].transactionId, this.transactionId);
});
When(
  "the charger reuses the start message ID with another meter value",
  async function () {
    await this.call(
      "StartTransaction",
      { ...this.startRequest.payload, meterStart: 100001 },
      this.startRequest.id,
    );
  },
);
When("the charger resends the start using a new message ID", async function () {
  await this.call("StartTransaction", this.startRequest.payload);
});
When("the charger repeats the stop using {string}", async function (kind) {
  await this.call(
    "StopTransaction",
    this.stopRequest.payload,
    kind === "the same ID" ? this.stopRequest.id : randomUUID(),
  );
});
When("the charger submits a conflicting final meter", async function () {
  await this.call("StopTransaction", {
    ...this.stopRequest.payload,
    meterStop: 102000,
  });
});
When("the charger stops with another driver's token", async function () {
  await this.call("StopTransaction", {
    ...this.stopPayload(),
    idTag: "another-driver",
  });
});
Then("the session remains active with meter {int} Wh", async function (meter) {
  const s = (await this.overview()).sessions[0];
  assert.equal(s.stopped_at, null);
  assert.equal(s.meter_last, meter);
  assert.equal(s.cost_pence, null);
});
When(
  "the charger sends an invalid energy sample {string}",
  async function (kind) {
    const payload = this.meterPayload("101000");
    const sample = payload.meterValue[0].sampledValue[0];
    const cases = {
      "decreasing energy": { value: "99999" },
      "negative energy": { value: "-1" },
      "nonnumeric energy": { value: "NaN" },
      "fractional Wh": { value: "100000.5" },
      "excessive energy": { value: "2147483648" },
      "power unit": { unit: "W" },
      "phase only": { phase: "L1" },
      "signed reading": { format: "SignedData" },
      "inlet location": { location: "Inlet" },
      "missing import energy": { measurand: "Power.Active.Import" },
    };
    if (cases[kind]) Object.assign(sample, cases[kind]);
    else if (kind === "duplicate totals")
      payload.meterValue[0].sampledValue.push({ ...sample });
    else if (kind === "old timestamp")
      payload.meterValue[0].timestamp = "2020-01-01T00:00:00Z";
    else throw new Error(`Unknown sample ${kind}`);
    await this.call("MeterValues", payload);
  },
);
When("the charger submits a partly invalid meter batch", async function () {
  const payload = this.meterPayload("101000");
  payload.meterValue.push({
    timestamp: this.timestamp(),
    sampledValue: [{ value: "99000" }],
  });
  await this.call("MeterValues", payload);
});
When(
  "the charger repeats an identical meter reading with a new message ID",
  async function () {
    const p = this.meterPayload("101000");
    await this.accepted("MeterValues", p);
    await this.call("MeterValues", p);
  },
);
When(
  "the charger changes a previously recorded reading at the same timestamp",
  async function () {
    const p = this.meterPayload("101000");
    await this.accepted("MeterValues", p);
    p.meterValue[0].sampledValue[0].value = "102000";
    await this.call("MeterValues", p);
  },
);
When("the charger submits a stop with {string}", async function (kind) {
  const p = this.stopPayload();
  if (kind === "lower final meter") p.meterStop = 100500;
  else p.timestamp = "2020-01-01T00:00:00Z";
  await this.call("StopTransaction", p);
});
Then(
  "the settlement requires review without capturing money",
  async function () {
    const s = (await this.overview()).sessions[0];
    assert.equal(s.payment_state, "requires_review");
    assert.equal(s.captured_pence, null);
  },
);
When("the backend restarts and the charger reconnects", async function () {
  await this.disconnect();
  await this.env.stopBackend();
  await this.env.startBackend();
  await this.connect();
  assert.equal(this.handshake, 101);
});
Given("the next session insert will fail in the database", function () {
  this.env.failure = "INSERT INTO sessions";
});
When("the charger retries the failed OCPP request", async function () {
  const request = this.lastCall;
  await this.call(request.action, request.payload, request.id);
});
