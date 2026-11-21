#!/usr/bin/env node
// Writes the SQL that loads a REMOTE D1 with the seed data and gives the admin user a random password.
//   node scripts/deploy-sql.mjs [--out .deploy/seed.sql] [--staff-no MPS-ADM01]
//   npx wrangler d1 execute gocart-db --remote --file .deploy/seed.sql
// The statements are the same ones scripts/seed.mjs loads locally (scripts/lib/seed-data.mjs), with their parameters
// inlined because `d1 execute --file` takes plain SQL. The password goes only to .deploy-admin.txt (mode 600, gitignored).
import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { hashPassword } from "../src/core/password.ts";
import { ROOT, readCopy, readJson } from "./lib/local.mjs";
import { buildSeedStatements } from "./lib/seed-data.mjs";

const PASSWORD_BYTES = 18;
const OWNER_ONLY = 0o600;
const CREDENTIALS = ".deploy-admin.txt";

function literal(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return String(value);
  return `'${String(value).replaceAll("'", "''")}'`;
}

function inline({ sql, params }) {
  let index = 0;
  return `${sql.replace(/\?/g, () => literal(params[index++]))};`;
}

async function main() {
  const { values } = parseArgs({ options: { out: { type: "string", default: ".deploy/seed.sql" }, "staff-no": { type: "string", default: "MPS-ADM01" }, url: { type: "string", default: "" } } });
  const statements = buildSeedStatements({ seed: readJson("seed", "seed.json"), copy: readCopy(), theme: readJson("seed", "theme.json"), nav: readJson("seed", "nav.json") });
  const password = randomBytes(PASSWORD_BYTES).toString("base64url");
  const hash = await hashPassword(password);
  const sql = [...statements.map(inline), `UPDATE users SET pw_hash = ${literal(hash)} WHERE staff_no = ${literal(values["staff-no"])};`].join("\n");

  const out = join(ROOT, values.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${sql}\n`);
  const credentials = join(ROOT, CREDENTIALS);
  writeFileSync(credentials, `GoCart admin\nURL: ${values.url}\nNo. Pekerja: ${values["staff-no"]}\nKata laluan: ${password}\n`, { mode: OWNER_ONLY });
  chmodSync(credentials, OWNER_ONLY);
  process.stdout.write(`${statements.length} statements + admin password -> ${values.out}; login saved to app/${CREDENTIALS} (not shown here)\n`);
}

await main();
