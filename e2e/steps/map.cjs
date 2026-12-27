const { Before, After, Given, When, Then } = require("@cucumber/cucumber");
const { expect: baseExpect } = require("@playwright/test");
const expect = baseExpect.configure({ timeout: 12000 });
const assert = require("node:assert/strict");
const tilePattern = "https://tile.openstreetmap.org/**";
// Deterministic tiles: these tests never depend on or load the external tile service.
Before({ tags: "@map" }, async function () {
  this.savedLocation = (
    await this.env.db.query(
      "SELECT * FROM charger_locations WHERE charger_id='EVSE-001'",
    )
  ).rows[0];
  await this.page.route(tilePattern, (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
});
After({ tags: "@map" }, async function () {
  if (this.savedLocation) {
    const l = this.savedLocation;
    await this.env.db.query(
      `INSERT INTO charger_locations(charger_id,name,address,latitude,longitude,connector_type,max_power_kw,demo_location)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(charger_id) DO UPDATE SET name=$2,address=$3,latitude=$4,longitude=$5,connector_type=$6,max_power_kw=$7,demo_location=$8`,
      [
        l.charger_id,
        l.name,
        l.address,
        l.latitude,
        l.longitude,
        l.connector_type,
        l.max_power_kw,
        l.demo_location,
      ],
    );
  }
});
When("the visitor opens the live map", async function () {
  await this.page.goto(this.env.webUrl + "/map");
  await expect(
    this.page.getByRole("heading", { name: "Find a charging point" }),
  ).toBeVisible();
  await expect(
    this.page.getByRole("region", { name: "Charging point map", exact: true }),
  ).toBeVisible();
});
Then("the map station status is {string}", async function (status) {
  await expect(this.page.locator(".map-station .map-status")).toHaveText(
    status,
  );
});
When("the visitor selects the map marker", async function () {
  await this.page.locator(".charge-pin").click();
});
When("the visitor selects the map station", async function () {
  await this.page
    .getByRole("button", { name: "View EVSE-001", exact: true })
    .click();
});
Then(
  "the map shows station details and a demo location label",
  async function () {
    const details = this.page.getByRole("article", {
      name: "Selected charging point",
    });
    await expect(details).toContainText("ILLUSTRATIVE DEMO LOCATION");
    await expect(details).toContainText("Type 2");
    await expect(details).toContainText("EVSE-001 · Connector 1");
  },
);
Then("the map has no browser errors", function () {
  assert.deepEqual(this.pageErrors, []);
});
Then("the map reports session energy {string}", async function (energy) {
  await expect(this.page.getByTestId("map-session-energy")).toHaveText(energy);
});
Then("the map no longer shows an active session", async function () {
  await expect(this.page.locator(".map-active-session")).toHaveCount(0);
  await expect(this.page.locator(".map-detail")).toContainText(
    "No active transaction reported.",
  );
});
When("the visitor searches the map for {string}", async function (query) {
  await this.page.getByRole("searchbox").fill(query);
});
When("the visitor filters the map by {string}", async function (status) {
  await this.page
    .getByRole("group", { name: "Filter by status" })
    .getByRole("button", { name: status, exact: true })
    .click();
});
When("the visitor clears map filters", async function () {
  await this.page.getByRole("button", { name: "Clear filters" }).click();
});
Then("the map has no matching stations", async function () {
  await expect(
    this.page.getByRole("heading", { name: "No charging points found" }),
  ).toBeVisible();
  await expect(this.page.locator(".charge-pin")).toHaveCount(0);
});
Given("a simulated authorisation reserves the map station", async function () {
  assert.equal((await this.authorise()).status, 201);
});
Given("the map charger reports a fault", async function () {
  await this.status("Faulted");
});
Then("the map says charging cannot be confirmed", async function () {
  await expect(this.page.locator(".map-active-session")).toContainText(
    "current charging cannot be confirmed",
  );
});
Then("the map warns that availability is unconfirmed", async function () {
  await expect(this.page.locator(".error[role=alert]")).toContainText(
    "availability is unconfirmed",
  );
  await expect(this.page.locator(".map-station .map-status")).toHaveText(
    "Unconfirmed",
  );
});
Then("the last map station remains visible", async function () {
  await expect(
    this.page.getByRole("button", { name: "View EVSE-001", exact: true }),
  ).toBeVisible();
});
Then("the map clears the update warning", async function () {
  await expect(this.page.locator(".error[role=alert]")).toHaveCount(0);
});
Given("the browser cannot reach the map API", async function () {
  await this.page.route("**/api/map", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "Live updates unavailable." }),
    }),
  );
});
Then("the map explains that no station data is available", async function () {
  await expect(this.page.locator(".error[role=alert]")).toContainText(
    "No charging-point data is available yet.",
  );
});
Given("map background tiles fail to load", async function () {
  await this.page.unroute(tilePattern);
  await this.page.route(tilePattern, (route) => route.abort());
});
Then("the map reports a background failure", async function () {
  await expect(
    this.page.getByText("Map background unavailable.", { exact: false }),
  ).toBeVisible();
});
Given("the map station has no configured location", async function () {
  await this.env.db.query(
    "DELETE FROM charger_locations WHERE charger_id='EVSE-001'",
  );
});
Then("the map explains the unmapped station", async function () {
  await expect(
    this.page.getByText("1 station(s) have no location and cannot be plotted."),
  ).toBeVisible();
  await expect(this.page.locator(".charge-pin")).toHaveCount(0);
});
Then(
  "the map API contains only public station and session-summary fields",
  async function () {
    const response = await this.page.request.get(this.env.webUrl + "/api/map");
    assert.equal(response.status(), 200);
    assert.ok(response.headers()["cache-control"].includes("no-store"));
    const json = await response.json();
    const point = json.points[0];
    assert.deepEqual(
      Object.keys(point).sort(),
      [
        "id",
        "name",
        "address",
        "latitude",
        "longitude",
        "connectorId",
        "connectorType",
        "maxPowerKw",
        "demoLocation",
        "online",
        "lastSeen",
        "status",
        "reportedStatus",
        "powerKw",
        "activeSession",
      ].sort(),
    );
    assert.deepEqual(
      Object.keys(point.activeSession).sort(),
      ["startedAt", "energyKwh", "meterUpdatedAt"].sort(),
    );
    assert.ok(!JSON.stringify(json).includes(this.env.config.apiKey));
    assert.ok(!JSON.stringify(json).includes(this.payment.id_tag));
  },
);
Then("the backend map endpoint requires the operator key", async function () {
  const response = await fetch(this.env.base + "/api/map");
  assert.equal(response.status, 401);
});
