const { existsSync } = require("node:fs");
const { resolve } = require("node:path");

// Next.js dev workers forward execArgv through NODE_OPTIONS, which cannot
// contain --env-file. Load the shared local environment before starting Next.
const envPath = resolve(__dirname, "../.env");
if (existsSync(envPath)) process.loadEnvFile(envPath);
require("next/dist/bin/next");
