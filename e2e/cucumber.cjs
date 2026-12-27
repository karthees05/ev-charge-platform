const { mkdirSync } = require("node:fs");
mkdirSync("artifacts/reports", { recursive: true });
const report = (name) =>
  process.argv.includes("--dry-run")
    ? ["summary"]
    : [
        "progress",
        `html:artifacts/reports/${name}.html`,
        `json:artifacts/reports/${name}.json`,
      ];
const common = {
  paths: ["features/**/*.feature"],
  require: ["support/world.cjs", "support/hooks.cjs", "steps/**/*.cjs"],
  parallel: 0,
  retry: 0,
};
module.exports = {
  default: { ...common, format: report("cucumber") },
  headed: {
    ...common,
    format: report("cucumber-headed"),
    tags: "@ui",
    worldParameters: { headed: true, slowMo: 180, stepPause: 600 },
  },
  api: { ...common, format: report("cucumber-api"), tags: "not @ui" },
};
