import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";
import { ROOT } from "./root.mjs";

export { ROOT };

export function readJson(...parts) {
  return JSON.parse(readFileSync(join(ROOT, ...parts), "utf8"));
}

/** seed/copy/<module>.json -> { module: { key: text } } */
export function readCopy() {
  const dir = join(ROOT, "seed", "copy");
  const names = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  return Object.fromEntries(names.map((name) => [name.replace(/\.json$/, ""), readJson("seed", "copy", name)]));
}

/**
 * Local D1 + R2 bindings backed by the same state dir `wrangler pages dev --persist-to` uses
 * (wrangler keeps its stores under <persist-to>/v3).
 */
export async function openLocal() {
  const persistTo = process.env.GOCART_PERSIST_TO || ".wrangler/state";
  const proxy = await getPlatformProxy({ configPath: join(ROOT, "wrangler.toml"), persist: { path: join(ROOT, persistTo, "v3") } });
  return { env: proxy.env, close: () => proxy.dispose(), persistTo };
}
