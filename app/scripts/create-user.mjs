#!/usr/bin/env node
// Sets (or creates) a user's password. The password only ever comes from env GOCART_PASSWORD.
// Usage: GOCART_PASSWORD=... node scripts/create-user.mjs <staff_no> [--name "..." --role pemohon --title "..."]
import { parseArgs } from "node:util";
import { hashPassword } from "../src/core/password.ts";
import { openLocal } from "./lib/local.mjs";

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

async function upsert(db, staffNo, options, hash) {
  const existing = await db.prepare("SELECT id FROM users WHERE staff_no = ?").bind(staffNo).first();
  if (existing) {
    await db.prepare("UPDATE users SET pw_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?").bind(hash, existing.id).run();
    return "password updated";
  }
  if (!options.name || !options.role) fail(`user ${staffNo} does not exist: pass --name and --role to create it`);
  await db.prepare("INSERT INTO users (staff_no, name, title, role_code, active, pw_hash, demo) VALUES (?, ?, ?, ?, 1, ?, 0)")
    .bind(staffNo, options.name, options.title ?? "", options.role, hash).run();
  return "user created";
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { name: { type: "string" }, role: { type: "string" }, title: { type: "string" } } });
  const staffNo = positionals[0];
  const password = process.env.GOCART_PASSWORD;
  if (!staffNo) fail("usage: GOCART_PASSWORD=... node scripts/create-user.mjs <staff_no> [--name --role --title]");
  if (!password || password.length < 8) fail("set GOCART_PASSWORD (at least 8 characters)");
  const local = await openLocal();
  try {
    const result = await upsert(local.env.DB, staffNo, values, await hashPassword(password));
    process.stdout.write(`${staffNo}: ${result} (${local.persistTo})\n`);
  } finally {
    await local.close();
  }
}

await main();
