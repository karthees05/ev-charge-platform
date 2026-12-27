const { Given, When, Then } = require("@cucumber/cucumber");
const { expect } = require("@playwright/test");
const assert = require("node:assert/strict");
function metric(page, label) {
  return page.locator(".metric").filter({ hasText: label }).locator("strong");
}
When("the operator opens the dashboard", async function () {
  await this.page.goto(this.env.webUrl);
  await expect(
    this.page.getByRole("heading", { name: "Charging overview" }),
  ).toBeVisible();
});
Then("the dashboard shows the simulation notice", async function () {
  await expect(
    this.page.getByText("Simulation environment", { exact: true }),
  ).toBeVisible();
  await expect(
    this.page.getByText(
      "Virtual chargers and simulated payments. No money is collected.",
    ),
  ).toBeVisible();
});
Then("the empty-session guidance is visible", async function () {
  await expect(
    this.page.getByRole("heading", { name: "Your first charge starts here" }),
  ).toBeVisible();
});
Then("the connected charger count is {string}", async function (count) {
  await expect(metric(this.page, "Connected chargers")).toHaveText(count, {
    timeout: 12000,
  });
});
Then("the dashboard has no browser errors", function () {
  assert.deepEqual(this.pageErrors, []);
});
When(
  "the charger starts a session with a {int} pence hold",
  async function (hold) {
    await this.start(hold);
  },
);
Then("the dashboard shows an active session", async function () {
  await expect(this.page.locator("#sessions tbody tr")).toHaveCount(1, {
    timeout: 12000,
  });
  await expect(
    this.page.locator("#sessions").getByText("In progress", { exact: true }),
  ).toBeVisible();
  await expect(metric(this.page, "Active sessions")).toHaveText("1");
});
Then("the dashboard shows delivered energy {string}", async function (value) {
  await expect(metric(this.page, "Energy delivered")).toHaveText(value, {
    timeout: 12000,
  });
});
Then("the network table shows power {string}", async function (value) {
  await expect(this.page.locator("#network tbody tr td").nth(2)).toHaveText(
    value,
    { timeout: 12000 },
  );
});
Then(
  "the dashboard shows a completed session costing {string}",
  async function (cost) {
    const row = this.page.locator("#sessions tbody tr");
    await expect(row).toHaveCount(1, { timeout: 12000 });
    await expect(row.getByText("Completed", { exact: true })).toBeVisible({
      timeout: 12000,
    });
    await expect(row.getByText(cost, { exact: true })).toBeVisible();
    await expect(row.getByText("captured", { exact: true })).toBeVisible();
  },
);
Then("the simulated revenue is {string}", async function (value) {
  await expect(metric(this.page, "Simulated revenue")).toHaveText(value, {
    timeout: 12000,
  });
});
Then("only one session row is visible", async function () {
  await expect(this.page.locator("#sessions tbody tr")).toHaveCount(1);
});
Then("the dashboard shows payment status {string}", async function (value) {
  await expect(
    this.page.locator("#sessions tbody tr").getByText(value, { exact: true }),
  ).toBeVisible({ timeout: 12000 });
});
Then("the network table shows status {string}", async function (value) {
  await expect(this.page.locator("#network tbody tr td").nth(1)).toHaveText(
    value,
    { timeout: 12000 },
  );
});
When("the backend becomes unavailable", async function () {
  await this.disconnect();
  await this.env.stopBackend();
});
When("the backend becomes available again", async function () {
  await this.env.startBackend();
});
Then("the dashboard shows an availability error", async function () {
  await expect(
    this.page.getByRole("alert").filter({ hasText: "Platform unavailable" }),
  ).toContainText("Platform unavailable", { timeout: 12000 });
});
Then("the last successful session remains visible", async function () {
  await expect(
    this.page.getByRole("alert").filter({ hasText: "Platform unavailable" }),
  ).toContainText("Showing the last successful update.");
  await expect(
    this.page.locator("#sessions tbody tr").getByText("£0.68", { exact: true }),
  ).toBeVisible();
});
Then("the dashboard clears the availability error", async function () {
  await expect(
    this.page.getByRole("alert").filter({ hasText: "Platform unavailable" }),
  ).toHaveCount(0, { timeout: 12000 });
});
Given("the browser uses a mobile viewport", async function () {
  await this.page.setViewportSize({ width: 375, height: 812 });
});
Then("the page fits the mobile viewport", async function () {
  assert.equal(
    await this.page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
});
When(
  "the operator requests an unsupported dashboard proxy endpoint",
  async function () {
    const response = await this.page.request.get(
      `${this.env.webUrl}/api/platform/forbidden`,
    );
    this.httpStatus = response.status();
  },
);
Then(
  "browser-facing responses do not contain the operator API credential",
  async function () {
    const html = await this.page.content();
    assert.ok(!html.includes(this.env.config.apiKey));
    const response = await this.page.request.get(
      `${this.env.webUrl}/api/platform/overview`,
    );
    expect(response.status()).toBe(200);
    assert.ok(!(await response.text()).includes(this.env.config.apiKey));
  },
);
