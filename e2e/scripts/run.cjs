const { spawnSync } = require("node:child_process");
const { cpSync, mkdirSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const root = resolve(__dirname, "../..");
const folder = resolve(root, "e2e");
const args = process.argv.slice(2);
const api = args.includes("--api");
const headed = args.includes("--headed");
const skipBuild = args.includes("--skip-build");
function run(command, argv, cwd) {
  const result = spawnSync(command, argv, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!skipBuild) {
  run("npm", ["run", "build", "-w", "@ev/backend"], root);
  run("npm", ["run", "build", "-w", "@ev/simulator"], root);
  if (!api) {
    // Build a copy so an existing `next dev` preview keeps its own .next files.
    const app = resolve(folder, ".runtime/admin");
    mkdirSync(app, { recursive: true });
    for (const name of [
      "app",
      "next.config.ts",
      "tsconfig.json",
      "package.json",
    ])
      cpSync(resolve(root, "frontend/admin-portal", name), resolve(app, name), {
        recursive: true,
      });
    writeFileSync(
      resolve(app, "next-env.d.ts"),
      '/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n',
    );
    run(
      process.execPath,
      [require.resolve("next/dist/bin/next"), "build"],
      app,
    );
  }
}
const extra = args.filter(
  (arg) => !["--api", "--headed", "--skip-build"].includes(arg),
);
run(
  process.execPath,
  [
    resolve(
      require.resolve("@cucumber/cucumber/package.json"),
      "../bin/cucumber.js",
    ),
    ...(api || headed ? ["--profile", api ? "api" : "headed"] : []),
    ...extra,
  ],
  folder,
);
