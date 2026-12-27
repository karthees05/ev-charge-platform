const { Given, When, Then } = require("@cucumber/cucumber");
const assert = require("node:assert/strict");
const { until } = require("../support/environment.cjs");
When(
  "the device publishes valid telemetry with power {float} kW",
  async function (power) {
    await this.env.publish(this.telemetry({ powerKw: power }));
    await until(
      async () =>
        (await this.overview()).chargers[0].telemetry?.powerKw === power,
      "Telemetry did not arrive",
    );
  },
);
Then("the overview eventually shows power {float} kW", async function (power) {
  await until(
    async () =>
      (await this.overview()).chargers[0].telemetry?.powerKw === power,
    "Telemetry power did not match",
  );
});
When(
  "the device publishes {string} telemetry followed by a valid marker",
  async function (kind) {
    let payload = this.telemetry();
    let topic = "evse/UK/EVSE-001/telemetry";
    if (kind === "malformed JSON") payload = "{bad";
    else if (kind === "missing fields") payload = { chargerId: "EVSE-001" };
    else if (kind === "wrong station") payload.chargerId = "OTHER";
    else if (kind === "wrong topic") topic = "evse/UK/OTHER/telemetry";
    else if (kind === "negative power") payload.powerKw = -1;
    else if (kind === "invalid connector") payload.connectorId = 2;
    else if (kind === "unexpected field") payload.extra = true;
    else if (kind === "oversized packet") payload = "x".repeat(17000);
    else throw new Error(`Unknown telemetry case ${kind}`);
    this.initialTelemetryWrites = this.env.telemetryWrites;
    await this.env.publish(payload, topic);
    this.marker = this.telemetry({ powerKw: 2.34, temperature: 42.1 });
    await this.env.publish(this.marker);
  },
);
Then("only the valid marker is persisted", async function () {
  await until(
    async () =>
      (await this.overview()).chargers[0].telemetry?.temperature === 42.1,
    "Valid telemetry marker not persisted",
  );
  assert.equal(this.env.telemetryWrites - this.initialTelemetryWrites, 1);
  assert.deepEqual((await this.overview()).chargers[0].telemetry, this.marker);
});
When("the device publishes the same telemetry twice", async function () {
  await this.env.publish(this.telemetry());
  await this.env.publish(this.telemetry());
});
Given("the next health query will fail in the database", function () {
  this.env.failure = "SELECT 1";
});
When("the operator checks platform health", async function () {
  const response = await fetch(`${this.env.base}/health`);
  this.httpStatus = response.status;
  this.httpBody = await response.json();
});
Then("the HTTP error contains no database implementation details", function () {
  const body = JSON.stringify(this.httpBody);
  assert.ok(!body.includes("E2E injected"));
  assert.ok(!body.includes("SELECT"));
  assert.ok(!body.includes("stack"));
});
When("the operator reads the platform overview", async function () {
  this.snapshot = await this.overview();
});
Then(
  "the overview excludes payment tokens and payment identifiers",
  function () {
    const s = this.snapshot.sessions[0];
    assert.equal(s.id_tag, undefined);
    assert.equal(s.payment_id, undefined);
    assert.ok(!JSON.stringify(this.snapshot).includes(this.payment.id_tag));
  },
);
When("the saved telemetry is {int} seconds old", async function (seconds) {
  await this.env.db.query("UPDATE chargers SET telemetry_at=$1", [
    new Date(Date.now() - seconds * 1000).toISOString(),
  ]);
});
