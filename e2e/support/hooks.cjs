const {
  BeforeAll,
  AfterAll,
  Before,
  After,
  AfterStep,
  setDefaultTimeout,
} = require("@cucumber/cucumber");
const { mkdirSync } = require("node:fs");
const { resolve } = require("node:path");
const { randomUUID } = require("node:crypto");
const { environment, delay } = require("./environment.cjs");
setDefaultTimeout(20000);
BeforeAll({ timeout: 30000 }, async function () {
  await environment.start();
});
AfterAll({ timeout: 30000 }, async function () {
  await environment.stop();
});
Before(async function ({ pickle }) {
  await environment.reset();
  this.scenarioName = pickle.name;
});
Before({ tags: "@ui", timeout: 60000 }, async function () {
  await environment.ensureWeb(this.parameters);
  this.context = await environment.browser.newContext({
    viewport: { width: 1440, height: 960 },
  });
  await this.context.tracing.start({
    screenshots: true,
    snapshots: true,
    sources: true,
  });
  this.page = await this.context.newPage();
  this.pageErrors = [];
  this.page.on("pageerror", (error) => this.pageErrors.push(error.message));
  this.page.setDefaultTimeout(12000);
});
AfterStep(async function () {
  if (this.page) {
    await this.attach(
      await this.page.screenshot({ fullPage: true }),
      "image/png",
    );
    if (this.parameters.stepPause) await delay(this.parameters.stepPause);
  }
});
After({ timeout: 30000 }, async function ({ result }) {
  try {
    if (this.messages.length)
      await this.attach(
        JSON.stringify(this.messages, null, 2),
        "application/json",
      );
    if (this.page) {
      const name =
        this.scenarioName.replace(/[^a-zA-Z0-9]+/g, "-").slice(0, 100) +
        "-" +
        randomUUID().slice(0, 8);
      mkdirSync("artifacts/traces", { recursive: true });
      mkdirSync("artifacts/screenshots", { recursive: true });
      await this.page.screenshot({
        path: resolve("artifacts/screenshots", name + ".png"),
        fullPage: true,
      });
      await this.context.tracing.stop({
        path: resolve("artifacts/traces", name + ".zip"),
      });
      if (this.pageErrors.length)
        await this.attach(JSON.stringify(this.pageErrors), "application/json");
      await this.context.close();
    }
    if (result.status === "FAILED" && environment.webLog)
      await this.attach(environment.webLog, "text/plain");
  } finally {
    if (this.station) await this.station.close();
    await this.close();
    environment.failure = null;
  }
});
