import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "./app-env";
import { Auth } from "./core/auth";
import { Copy } from "./core/copy";
import { createRepos } from "./core/repos";
import { SESSION_COOKIE, csrfPassed, secureCookie } from "./csrf";
import { Theme } from "./core/theme";
import { problemPage } from "./ui/pages";

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/** Loads settings, copy, theme and nav in one D1 round trip, then resolves the session cookie to a user. */
export const boot: MiddlewareHandler<AppEnv> = async (c, next) => {
  const repos = createRepos(c.env.DB);
  const data = await repos.settings.boot();
  const copy = new Copy(data.texts);
  const auth = new Auth(repos.users, data.settings);
  c.set("repos", repos);
  c.set("settings", data.settings);
  c.set("copy", copy);
  c.set("t", copy.t);
  c.set("themeCss", new Theme(data.tokens).css());
  c.set("nav", data.nav);
  c.set("roles", data.roles);
  c.set("auth", auth);
  c.set("user", await auth.resolve(getCookie(c, SESSION_COOKIE)));
  await next();
};

/**
 * Role guard for a sub-app: signed-out visitors go to the login page, a signed-in user of another role
 * gets the 403 page. With no roles listed, any signed-in user passes.
 */
export function requireRole(...roles: string[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.var.user;
    if (!user) return c.redirect("/", 303);
    if (roles.length && !roles.includes(user.role_code)) return problemPage(c, 403);
    await next();
  };
}

/**
 * Refuses every state-changing request (anything but GET/HEAD/OPTIONS, for every role and for the login forms) that
 * does not carry this browser's form token, or that names another origin. On top of the SameSite=Strict cookies.
 */
export const csrf: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (SAFE_METHODS.includes(c.req.method) || (await csrfPassed(c))) return next();
  return c.var.user ? problemPage(c, 403) : c.text(c.var.t("error.403.title"), 403);
};

export function openSession(c: Context<AppEnv>, token: string, maxAgeSeconds: number): void {
  setCookie(c, SESSION_COOKIE, token, { path: "/", httpOnly: true, sameSite: "Strict", secure: secureCookie(c), maxAge: maxAgeSeconds });
}

export function sessionToken(c: Context<AppEnv>): string | undefined {
  return getCookie(c, SESSION_COOKIE);
}

export function closeSession(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}
