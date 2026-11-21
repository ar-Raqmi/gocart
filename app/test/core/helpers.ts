import { env } from "cloudflare:workers";
import { applySeed, buildSeedStatements } from "../../scripts/lib/seed-data.mjs";
import auth from "../../seed/copy/auth.json";
import common from "../../seed/copy/common.json";
import nav from "../../seed/nav.json";
import seed from "../../seed/seed.json";
import theme from "../../seed/theme.json";
import { Copy } from "../../src/core/copy";
import { type Repos, createRepos } from "../../src/core/repos";
import type { RequestRow, UserRow } from "../../src/core/types";
import { Workflow } from "../../src/core/workflow";

export { seed, theme };

/** Fixed "now" so reference numbers and timestamps are predictable: 15 Nov 2026 10:00 MYT. */
export const NOW = new Date("2026-11-15T02:00:00Z");

export interface World { repos: Repos; workflow: Workflow; settings: Map<string, string> }

/** Wipes and reloads the canonical seed, then builds a Workflow exactly as the app does. */
export async function freshWorld(clock = () => NOW): Promise<World> {
  await applySeed(env.DB, buildSeedStatements({ seed, copy: { common, auth }, theme, nav }));
  const repos = createRepos(env.DB);
  const boot = await repos.settings.boot();
  const workflow = await Workflow.load(repos, boot.settings, new Copy(boot.texts).t, clock);
  return { repos, workflow, settings: boot.settings };
}

export async function userByKey(world: World, key: string): Promise<UserRow> {
  const index = seed.users.findIndex((user) => user.key === key);
  const user = await world.repos.users.find(index + 1);
  if (!user) throw new Error(`no seeded user ${key}`);
  return user;
}

export async function requestByRef(world: World, refNo: string): Promise<RequestRow> {
  const request = await world.repos.requests.findByRef(refNo);
  if (!request) throw new Error(`no request ${refNo}`);
  return request;
}

/** Puts a request into `status` with every quantity column filled, so any transition can be exercised from it. */
export async function forceStatus(refNo: string, status: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("UPDATE requests SET status = ? WHERE ref_no = ?").bind(status, refNo),
    env.DB.prepare("UPDATE request_items SET qty_recommended = qty_requested, qty_approved = qty_requested, qty_issued = qty_requested WHERE request_id = (SELECT id FROM requests WHERE ref_no = ?)").bind(refNo),
  ]);
}
