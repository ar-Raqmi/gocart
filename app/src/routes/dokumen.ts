import { type Context, Hono } from "hono";
import type { AppEnv } from "../app-env";
import { KewPs8Document } from "../core/kewps8";
import { Qr } from "../core/qr";
import type { RequestRow } from "../core/types";
import { mayRead } from "../core/workflow";
import { requireRole } from "../middleware";
import { homePath, problemPage } from "../ui/pages";
import { kewps8Page } from "../views/dokumen/kewps8";

type Ctx = Context<AppEnv>;
export const dokumen = new Hono<AppEnv>();

const guard = requireRole();
for (const prefix of ["/dokumen", "/qr"]) dokumen.use(`${prefix}/*`, guard);

/** The request named by `id` if the signed-in user may read it, else the error page to return. */
async function readable(c: Ctx, id: string): Promise<RequestRow | Response> {
  const request = /^\d+$/.test(id) ? await c.var.repos.requests.find(Number(id)) : null;
  if (!request || !c.var.user) return problemPage(c, 404);
  return mayRead(request, c.var.user) ? request : problemPage(c, 403);
}

dokumen.get("/dokumen/kewps8/:id", async (c) => {
  const { repos, settings, t, user } = c.var;
  const request = await readable(c, c.req.param("id"));
  if (request instanceof Response) return request;
  const [items, events] = await Promise.all([repos.requests.items(request.id), repos.requests.events(request.id)]);
  const doc = new KewPs8Document(request, items, events, settings, t);
  const back = (user && homePath(c, user.role_code)) ?? "/";
  return c.html(kewps8Page({ t, doc, themeCss: c.var.themeCss, back, appName: settings.get("app_name") ?? "" }).toString());
});

dokumen.get("/qr/:file", async (c) => {
  const match = /^(\d+)\.svg$/.exec(c.req.param("file"));
  if (!match) return problemPage(c, 404);
  const request = await readable(c, match[1]);
  if (request instanceof Response) return request;
  if (!request.qr_token) return problemPage(c, 404);
  return c.body(Qr.svg(request.qr_token), 200, { "content-type": "image/svg+xml", "cache-control": "private, max-age=300" });
});
