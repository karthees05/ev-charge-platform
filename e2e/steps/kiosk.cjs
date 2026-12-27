const { Given, When, Then } = require("@cucumber/cucumber");
const { expect } = require("@playwright/test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  InteractiveStation,
} = require("../../simulators/ocpp-charger/dist/station.js");
const { until } = require("../support/environment.cjs");
Given("a kiosk-controlled virtual charger", async function () {
  this.station = await new InteractiveStation({
    url: this.env.base.replace("http", "ws") + "/ocpp/EVSE-001",
    chargerId: "EVSE-001",
    password: this.env.config.devicePassword,
    mqttUrl: this.env.mqttUrl,
    tickMs: 400,
  }).start();
});
When("the customer opens the kiosk", async function () {
  await this.page.goto(this.env.webUrl + "/kiosk");
  await expect(
    this.page.getByRole("heading", { name: "1. Select your charger" }),
  ).toBeVisible();
});
When("selects the available kiosk connector", async function () {
  const button = this.page.getByRole("button", {
    name: /EVSE-001 · Connector 1/,
  });
  await expect(button).toBeEnabled();
  await button.click();
});
Then("continuing requires explicit tariff agreement", async function () {
  await expect(
    this.page.getByRole("button", { name: "Continue to authorisation" }),
  ).toBeDisabled();
});
When(
  /^(?:the customer agrees|agrees) to the tariff and continues$/,
  async function () {
    await this.page.getByRole("checkbox").check();
    const response = this.page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/kiosk/visit") && r.request().method() === "POST",
    );
    await this.page
      .getByRole("button", { name: "Continue to authorisation" })
      .click();
    const visitResponse = await response;
    const visitBody = await visitResponse.json();
    assert.equal(visitResponse.status(), 201, JSON.stringify(visitBody));
    this.kioskVisit = visitBody.id;
    assert.ok(this.kioskVisit);
    await expect(
      this.page.getByRole("heading", {
        name: "Authorise your simulated payment",
      }),
    ).toBeVisible();
  },
);
When(
  /^(?:the customer authorises|authorises) the simulated kiosk payment$/,
  async function () {
    await this.page
      .getByRole("button", { name: "Authorise £20 demo hold" })
      .click();
    await expect(
      this.page.getByRole("heading", { name: "Ready when you are" }),
    ).toBeVisible();
  },
);
Then("the kiosk offers a start request", async function () {
  await expect(
    this.page.getByRole("button", { name: "Start charging", exact: true }),
  ).toBeEnabled();
});
When(
  /^(?:the customer requests|requests) charging from the kiosk$/,
  async function () {
    await this.page
      .getByRole("button", { name: "Start charging", exact: true })
      .click();
  },
);
Then(
  "the kiosk confirms charging and displays metered progress",
  async function () {
    await expect(
      this.page.getByRole("heading", { name: "Charging in progress" }),
    ).toBeVisible();
    await until(
      async () =>
        (
          await this.env.db.query(
            "SELECT meter_last FROM sessions ORDER BY id DESC LIMIT 1",
          )
        ).rows[0]?.meter_last > 100000,
      "Interactive meter did not advance",
    );
    await expect(
      this.page.locator(".kiosk-meters article").first().locator("strong"),
    ).not.toContainText("0.000");
  },
);
When("the customer stops charging from the kiosk", async function () {
  await this.page
    .getByRole("button", { name: "Stop charging", exact: true })
    .click();
});
Then("the kiosk shows the final station-confirmed cost", async function () {
  await expect(
    this.page.getByRole("heading", { name: "Charging complete", exact: true }),
  ).toBeVisible();
  this.kioskSession = (
    await this.env.db.query("SELECT * FROM sessions ORDER BY id DESC LIMIT 1")
  ).rows[0];
  assert.ok(this.kioskSession.stopped_at);
  await expect(
    this.page.getByRole("button", { name: "Download receipt" }),
  ).toBeVisible();
});
When("the customer downloads the kiosk receipt", async function () {
  const download = this.page.waitForEvent("download");
  await this.page.getByRole("button", { name: "Download receipt" }).click();
  this.receiptText = fs.readFileSync(await (await download).path(), "utf8");
});
Then("the receipt matches the recorded charging session", function () {
  assert.ok(this.receiptText.includes("SIMULATED"));
  assert.ok(this.receiptText.includes("Not a VAT invoice"));
  assert.ok(
    this.receiptText.includes(
      "Final cost: £" + (this.kioskSession.cost_pence / 100).toFixed(2),
    ),
  );
  assert.ok(
    this.receiptText.includes(
      `Energy: ${((this.kioskSession.meter_last - this.kioskSession.meter_start) / 1000).toFixed(3)} kWh`,
    ),
  );
});
When("the customer clears the kiosk session", async function () {
  await this.page
    .getByRole("button", { name: "Done / clear my session" })
    .click();
});
Then(
  "the kiosk returns to charger selection without previous session data",
  async function () {
    await expect(
      this.page.getByRole("heading", { name: "1. Select your charger" }),
    ).toBeVisible();
    await expect(
      this.page.getByRole("button", { name: "Start charging", exact: true }),
    ).toHaveCount(0);
    await expect(
      this.page.getByRole("button", { name: "Download receipt" }),
    ).toHaveCount(0);
    assert.deepEqual(
      await this.page.evaluate(() => ({
        local: localStorage.length,
        session: sessionStorage.length,
      })),
      { local: 0, session: 0 },
    );
  },
);
Then("the previous kiosk access is revoked", async function () {
  await until(async () => {
    const r = await this.page.request.get(
      this.env.webUrl + "/api/kiosk/visit",
      { headers: { "X-Kiosk-Visit": this.kioskVisit } },
    );
    return r.status() === 401;
  }, "Old visit remained accessible");
  const cookies = await this.context.cookies();
  assert.ok(!cookies.some((c) => c.name === "ev-kiosk"));
});
When("simulates a declined kiosk payment", async function () {
  await this.page.getByText("Payment test options", { exact: true }).click();
  await this.page
    .getByRole("button", { name: "Simulate payment decline" })
    .click();
});
Then(
  "the kiosk explains the payment decline without creating a hold",
  async function () {
    await expect(this.page.locator(".kiosk-error")).toContainText(
      "Simulated payment declined",
    );
    assert.equal(
      (await this.env.db.query("SELECT * FROM payments")).rows.length,
      0,
    );
  },
);
Then("the unused kiosk hold is released", async function () {
  await until(
    async () =>
      (await this.env.db.query("SELECT state FROM payments")).rows[0]?.state ===
      "released",
    "Unused hold was not released",
  );
});
async function post(world, action, body = {}) {
  const response = await world.page.request.post(
    world.env.webUrl + "/api/kiosk/" + action,
    {
      headers: {
        Origin: world.env.webUrl,
        "X-Kiosk-Visit": world.kioskVisit ?? "",
      },
      data: body,
    },
  );
  world.kioskHttpStatus = response.status();
  return response;
}
When("submits a kiosk start request directly", async function () {
  await post(this, "start");
});
Then("the kiosk API response is {int}", function (status) {
  assert.equal(this.kioskHttpStatus, status);
});
Then("no kiosk charging session is created", async function () {
  assert.equal(
    (await this.env.db.query("SELECT * FROM sessions")).rows.length,
    0,
  );
});
Then("no kiosk visit is created", async function () {
  assert.equal(
    (await this.env.db.query("SELECT * FROM kiosk_visits")).rows.length,
    0,
  );
});
Given("the virtual charger will reject remote starts", function () {
  this.station.rejectStart = true;
});
Given("the virtual charger will accept remote starts", function () {
  this.station.rejectStart = false;
});
Then("the kiosk explains the charger rejection", async function () {
  await expect(this.page.locator(".kiosk-warning")).toContainText("rejected");
});
Then("another browser cannot access this kiosk visit", async function () {
  const other = await this.env.browser.newContext();
  try {
    const read = await other.request.get(this.env.webUrl + "/api/kiosk/visit", {
      headers: { "X-Kiosk-Visit": this.kioskVisit },
    });
    assert.equal(read.status(), 401);
    const stop = await other.request.post(this.env.webUrl + "/api/kiosk/stop", {
      headers: { Origin: this.env.webUrl, "X-Kiosk-Visit": this.kioskVisit },
      data: {},
    });
    assert.equal(stop.status(), 401);
  } finally {
    await other.close();
  }
});
When("a foreign website attempts to create a kiosk visit", async function () {
  const response = await this.page.request.post(
    this.env.webUrl + "/api/kiosk/visit",
    {
      headers: { Origin: "https://foreign.invalid" },
      data: {
        chargerId: "EVSE-001",
        tariffPence: 45,
        currency: "GBP",
        accepted: true,
      },
    },
  );
  this.kioskHttpStatus = response.status();
});
When(
  "the customer submits a kiosk visit without tariff consent",
  async function () {
    await post(this, "visit", {
      chargerId: "EVSE-001",
      tariffPence: 45,
      currency: "GBP",
      accepted: false,
    });
  },
);
When(
  "the customer submits a kiosk visit quoting an old tariff",
  async function () {
    await post(this, "visit", {
      chargerId: "EVSE-001",
      tariffPence: 40,
      currency: "GBP",
      accepted: true,
    });
  },
);
Given("the kiosk browser clock is controllable", async function () {
  await this.page.clock.install();
});
When("leaves the kiosk inactive for 91 seconds", async function () {
  await this.page.clock.fastForward(91000);
});
When("31 seconds pass after completion", async function () {
  await this.page.clock.fastForward(31000);
});
When(
  "the customer leaves and clears the active kiosk controls",
  async function () {
    await this.page
      .getByRole("button", { name: "Leave kiosk / clear my controls" })
      .click();
    await expect(this.page.getByRole("dialog")).toContainText(
      "active charge continues",
    );
    await this.page.getByRole("button", { name: "Clear session now" }).click();
  },
);
Then("the vehicle transaction remains active", async function () {
  const s = (await this.env.db.query("SELECT * FROM sessions")).rows[0];
  assert.equal(s.stopped_at, null);
});
When("requests an unfinished kiosk receipt directly", async function () {
  const r = await this.page.request.get(
    this.env.webUrl + "/api/kiosk/receipt",
    { headers: { "X-Kiosk-Visit": this.kioskVisit } },
  );
  this.kioskHttpStatus = r.status();
});
Given("the browser uses a tablet viewport", async function () {
  await this.page.setViewportSize({ width: 800, height: 1280 });
});
Then("the kiosk page fits the viewport", async function () {
  assert.ok(
    await this.page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
});
Then("the kiosk does not collect card or customer details", async function () {
  assert.equal(
    await this.page.locator('input:not([type="checkbox"])').count(),
    0,
  );
  await expect(
    this.page.getByText("SIMULATION · NO MONEY COLLECTED"),
  ).toBeVisible();
});
Given("the virtual kiosk charger disconnects", async function () {
  await this.station.close();
});
Then("the kiosk connector cannot be selected", async function () {
  await expect(
    this.page.getByRole("button", { name: /EVSE-001 · Connector 1/ }),
  ).toBeDisabled();
});
Given("the virtual station will not answer commands", function () {
  this.station.ignoreCommands = true;
});
Then("the kiosk explains an unconfirmed station command", async function () {
  await expect(this.page.locator(".kiosk-warning")).toContainText(
    "No station confirmation",
    { timeout: 14000 },
  );
  await expect(
    this.page.getByRole("heading", {
      name: "Waiting for the charger to start",
    }),
  ).toBeVisible();
});
When(
  "the customer repeats the unconfirmed start request directly",
  async function () {
    const result = await post(this, "start");
    assert.equal(result.status(), 201);
  },
);
Then("only one remote command was sent", function () {
  assert.equal(this.station.commandsReceived, 1);
});
Given("the virtual station will reject a stop", function () {
  this.station.rejectStop = true;
});
Given("the virtual station will accept a stop", function () {
  this.station.rejectStop = false;
});
When("a new customer opens the kiosk in another tab", async function () {
  this.otherTab = await this.context.newPage();
  await this.otherTab.goto(this.env.webUrl + "/kiosk");
  await expect(
    this.otherTab.getByRole("heading", { name: "1. Select your charger" }),
  ).toBeVisible();
});
When("submits two kiosk start requests simultaneously", async function () {
  const responses = await Promise.all([
    post(this, "start"),
    post(this, "start"),
  ]);
  assert.ok(responses.every((r) => r.status() === 201));
});
Then("exactly one kiosk charging session exists", async function () {
  assert.equal(
    (await this.env.db.query("SELECT * FROM sessions")).rows.length,
    1,
  );
});
