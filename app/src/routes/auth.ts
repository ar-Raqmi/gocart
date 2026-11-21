import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../app-env";
import type { LoginResult } from "../core/auth";
import { nowIso } from "../core/time";
import { closeSession, openSession, sessionToken } from "../middleware";
import { homePath, htmlPage, problemPage, setFlash, takeFlash } from "../ui/pages";
import { loginPage } from "../views/auth/login";

type Ctx = Context<AppEnv>;

export const auth = new Hono<AppEnv>();

async function showLogin(c: Ctx, error?: string, staffNo?: string): Promise<Response> {
  const { t, settings, themeCss, nav, repos } = c.var;
  const demoUsers = c.var.auth.demoMode ? await repos.users.demoUsers() : [];
  const page = loginPage({ t, settings, themeCss, nav, demoUsers, flash: takeFlash(c), error, staffNo });
  return htmlPage(c, page.toString(), error ? 401 : 200);
}

async function finish(c: Ctx, result: LoginResult, staffNo?: string): Promise<Response> {
  if (!result.ok) return showLogin(c, c.var.t(`auth.error.${result.reason}`), staffNo);
  openSession(c, result.token, result.maxAgeSeconds);
  await c.var.repos.audit.log(nowIso(), result.user.id, c.var.t("audit.login", { name: result.user.name }));
  return c.redirect(homePath(c, result.user.role_code) ?? "/", 303);
}

auth.get("/", async (c) => {
  const user = c.var.user;
  if (!user) return showLogin(c);
  const home = homePath(c, user.role_code);
  // A role without any nav entry has nowhere to land.
  return home ? c.redirect(home, 303) : problemPage(c, 403);
});

auth.post("/login", async (c) => {
  const form = await c.req.parseBody();
  const staffNo = String(form.staff_no ?? "");
  return finish(c, await c.var.auth.login(staffNo, String(form.password ?? "")), staffNo);
});

auth.post("/login/demo/:userId", async (c) => finish(c, await c.var.auth.demoLogin(Number(c.req.param("userId")))));

auth.post("/logout", async (c) => {
  await c.var.auth.logout(sessionToken(c));
  closeSession(c);
  setFlash(c, "ok", c.var.t("auth.flash.logout"));
  return c.redirect("/", 303);
});
