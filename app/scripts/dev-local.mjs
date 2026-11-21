#!/usr/bin/env node
// One command to a working local GoCart with a real admin login:
//   fresh .wrangler/state -> migrate -> seed -> random password for the admin user -> .local-admin.txt -> pages dev on 8788.
// The password is generated here with crypto randomness, handed to scripts/create-user.mjs through its environment and
// written only to app/.local-admin.txt (mode 600, gitignored). It is never printed.
// Usage: node scripts/dev-local.mjs [--no-serve] [--staff-no MPS-ADM01] [--port 8788]
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ROOT } from "./lib/root.mjs";

const STATE = ".wrangler/state";
const CREDENTIALS = ".local-admin.txt";
const PASSWORD_BYTES = 18;
const OWNER_ONLY = 0o600;

/** Runs one setup step in app/ against the local state; stops the launcher when it fails. */
function step(label, command, args, extraEnv = {}) {
  process.stdout.write(`${label}\n`);
  const done = spawnSync(command, args, { cwd: ROOT, env: { ...process.env, GOCART_PERSIST_TO: STATE, ...extraEnv }, stdio: ["ignore", "ignore", "inherit"] });
  if (done.status !== 0) {
    process.stderr.write(`${label} failed (exit ${done.status})\n`);
    process.exit(done.status ?? 1);
  }
}

function writeCredentials(url, staffNo, password) {
  const path = join(ROOT, CREDENTIALS);
  writeFileSync(path, `GoCart local admin\nURL: ${url}\nNo. Pekerja: ${staffNo}\nKata laluan: ${password}\n`, { mode: OWNER_ONLY });
  chmodSync(path, OWNER_ONLY); // an existing file keeps its old mode on rewrite
}

function main() {
  const { values } = parseArgs({ options: { "no-serve": { type: "boolean" }, "staff-no": { type: "string", default: "MPS-ADM01" }, port: { type: "string", default: "8788" } } });
  const url = `http://localhost:${values.port}/`;
  const password = randomBytes(PASSWORD_BYTES).toString("base64url");
  rmSync(join(ROOT, STATE), { recursive: true, force: true });
  step("1/3 migrate local D1", "npm", ["run", "-s", "db:migrate"]);
  step("2/3 seed D1 + R2", "node", ["scripts/seed.mjs"]);
  step(`3/3 set a random password for ${values["staff-no"]}`, "node", ["scripts/create-user.mjs", values["staff-no"]], { GOCART_PASSWORD: password });
  writeCredentials(url, values["staff-no"], password);
  process.stdout.write(`admin login for ${values["staff-no"]} written to app/${CREDENTIALS} (mode 600, gitignored); the password is not shown here\n`);
  if (values["no-serve"]) return;
  process.stdout.write(`starting ${url}\n`);
  // Own process group, so stopping the launcher also stops the wrangler process npm started.
  const server = spawn("npm", ["run", "-s", "dev"], { cwd: ROOT, env: { ...process.env, GOCART_PERSIST_TO: STATE, PORT: values.port }, stdio: "inherit", detached: true });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.kill(-server.pid, signal));
  server.on("exit", (code) => process.exit(code ?? 0));
}

main();
