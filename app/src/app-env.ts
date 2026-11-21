import type { Auth } from "./core/auth";
import type { Copy, Translate } from "./core/copy";
import type { Repos } from "./core/repos";
import type { NavItemRow, RoleRow, UserRow } from "./core/types";

export interface Bindings { DB: D1Database; MEDIA: R2Bucket }

/** Per-request values set by the `boot` middleware; read them with c.var.<name>. */
export interface Variables {
  repos: Repos; settings: Map<string, string>; copy: Copy; t: Translate; themeCss: string; nav: NavItemRow[];
  roles: RoleRow[]; auth: Auth; user: UserRow | null;
}

export type AppEnv = { Bindings: Bindings; Variables: Variables };
