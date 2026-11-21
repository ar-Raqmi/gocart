import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../app-env";
import { CSRF_FIELD, csrfToken } from "../csrf";
import { type Flash, note, pageHead } from "./components";
import { linkButton } from "./forms";
import { type SafeHtml, html } from "./html";
import { type Page, type ShellData, activeNav, layout } from "./layout";

type Ctx = Context<AppEnv>;
const FLASH_COOKIE = "gocart_flash";

/** Queue a one-time message for the next rendered page (POST -> 303 -> GET shows it). */
export function setFlash(c: Ctx, kind: Flash["kind"], text: string): void {
  setCookie(c, FLASH_COOKIE, JSON.stringify({ kind, text }), { path: "/", httpOnly: true, sameSite: "Strict", maxAge: 60 });
}

export function takeFlash(c: Ctx): Flash | null {
  const stored = getCookie(c, FLASH_COOKIE);
  if (!stored) return null;
  deleteCookie(c, FLASH_COOKIE, { path: "/" });
  try {
    const flash = JSON.parse(stored) as Flash;
    return typeof flash.text === "string" ? flash : null;
  } catch {
    return null;
  }
}

/** First nav entry of the role: where a user lands after login. */
export function homePath(c: Ctx, roleCode: string): string | undefined {
  return c.var.nav.find((item) => item.role_code === roleCode)?.path;
}

async function shellData(c: Ctx): Promise<ShellData> {
  const user = c.var.user;
  if (!user) throw new Error("render() needs a signed-in user; guard the route with requireRole()");
  const demoUsers = c.var.auth.demoMode ? await c.var.repos.users.demoUsers() : [];
  return { t: c.var.t, settings: c.var.settings, themeCss: c.var.themeCss, user, nav: c.var.nav, roles: c.var.roles, demoUsers, path: c.req.path, flash: takeFlash(c) };
}

export type PageStatus = 200 | 400 | 401 | 403 | 404 | 422 | 500;
const POST_FORM = /<form\b[^>]*\bmethod="post"[^>]*>/gi;

/**
 * Sends a full HTML document, adding this browser's form token to every `<form method="post">` in it. Doing it here,
 * once, is what lets the CSRF guard cover every form of every role without any view having to remember the field.
 */
export async function htmlPage(c: Ctx, markup: string, status: PageStatus = 200): Promise<Response> {
  if (markup.search(POST_FORM) < 0) return c.html(markup, status);
  const field = `<input type="hidden" name="${CSRF_FIELD}" value="${await csrfToken(c)}">`;
  return c.html(markup.replace(POST_FORM, (tag) => `${tag}${field}`), status);
}

/** Render a page inside the signed-in shell. This is what every role view returns. */
export async function render(c: Ctx, page: Page, status: PageStatus = 200): Promise<Response> {
  return htmlPage(c, layout(await shellData(c), page).toString(), status);
}

function problem(c: Ctx, code: 403 | 404 | 500): SafeHtml {
  const { t, user } = c.var;
  const home = user ? homePath(c, user.role_code) : undefined;
  return html`${pageHead({ title: t(`error.${code}.title`) })}
${note("alert", t(`error.${code}.title`), t(`error.${code}.text`), "red")}
<p class="page-actions">${linkButton(home ?? "/", t("error.back"), { variant: "primary", icon: "arrow" })}</p>`;
}

/** Error page: inside the shell when signed in, otherwise back to the login page. */
export async function problemPage(c: Ctx, code: 403 | 404 | 500): Promise<Response> {
  if (!c.var.user) return c.redirect("/", 303);
  return render(c, { title: c.var.t(`error.${code}.title`), body: problem(c, code) }, code);
}

/** Wave-1 stub body: the page title from the nav label + a "being built" note, so every route already renders in the shell. */
export async function placeholder(c: Ctx, titleKey?: string): Promise<Response> {
  const { t, user, nav } = c.var;
  const entry = activeNav(nav.filter((item) => item.role_code === user?.role_code), c.req.path);
  const title = t(titleKey ?? entry?.label_key ?? "stub.title");
  const body = html`${pageHead({ title })}${note("clip", t("stub.note.title"), t("stub.note.text"), "brass")}`;
  return render(c, { title, body });
}
