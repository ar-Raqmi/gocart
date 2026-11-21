#!/usr/bin/env node
// Wipes and reloads local D1 + R2 from seed/ (idempotent). State dir: GOCART_PERSIST_TO (default .wrangler/state).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { ROOT, openLocal, readCopy, readJson } from "./lib/local.mjs";
import { applySeed, buildSeedStatements } from "./lib/seed-data.mjs";

const MEDIA_DIR = join(ROOT, "seed", "media");
const TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".avif": "image/avif" };

function mediaFiles(dir = MEDIA_DIR) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? mediaFiles(path) : [path];
  });
}

async function uploadMedia(bucket) {
  const existing = await bucket.list();
  for (const object of existing.objects) await bucket.delete(object.key);
  let count = 0;
  for (const path of mediaFiles()) {
    const contentType = TYPES[extname(path).toLowerCase()];
    if (!contentType) continue;
    const key = relative(MEDIA_DIR, path).split("\\").join("/");
    await bucket.put(key, readFileSync(path), { httpMetadata: { contentType } });
    count += 1;
  }
  return count;
}

async function main() {
  const statements = buildSeedStatements({ seed: readJson("seed", "seed.json"), copy: readCopy(), theme: readJson("seed", "theme.json"), nav: readJson("seed", "nav.json") });
  const local = await openLocal();
  try {
    await applySeed(local.env.DB, statements);
    const media = await uploadMedia(local.env.MEDIA);
    process.stdout.write(`seeded ${statements.length} statements and ${media} media objects into ${local.persistTo}\n`);
  } finally {
    await local.close();
  }
}

await main();
