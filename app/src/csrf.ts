import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "./app-env";
import { randomToken, sha256Hex } from "./core/password";

export const SESSION_COOKIE = "gocart_session";
/** Hidden field every POST form carries; ui/pages.ts adds it to each rendered <form method="post">. */
export const CSRF_FIELD = "_csrf";
const CSRF_COOKIE = "gocart_csrf";
const CSRF_LABEL = "gocart-form";
const CSRF_COOKIE_SECONDS = 86_400;

/** Secure is dropped only for plain-http local development. */
export function secureCookie(c: Context<AppEnv>): boolean {
  return new URL(c.req.url).protocol === "https:";
}

/**
 * What the form token is derived from: the session cookie, or for a signed-out browser its own random cookie
 * (issued here when `issue` is set, i.e. while a page with forms is being rendered).
 */
function csrfSecret(c: Context<AppEnv>, issue: boolean): string | undefined {
  const known = getCookie(c, SESSION_COOKIE) ?? getCookie(c, CSRF_COOKIE);
  if (known || !issue) return known;
  const fresh = randomToken();
  setCookie(c, CSRF_COOKIE, fresh, { path: "/", httpOnly: true, sameSite: "Strict", secure: secureCookie(c), maxAge: CSRF_COOKIE_SECONDS });
  return fresh;
}

/** The form token of this browser for the page being rendered. */
export function csrfToken(c: Context<AppEnv>): Promise<string> {
  return sha256Hex(`${csrfSecret(c, true)}|${CSRF_LABEL}`);
}

const OWN_FETCH_SITES = ["same-origin", "none"];

/**
 * Whether the browser says the request comes from this site's own pages. `Sec-Fetch-Site` is the reliable signal:
 * the pages are served with `Referrer-Policy: no-referrer`, under which a same-origin form POST carries `Origin: null`.
 * A real Origin must name the host this request was sent to (the Host header, not c.req.url, which a local or
 * fronting proxy may rewrite). Clients that send neither header are left to the token check.
 */
function sameOrigin(c: Context<AppEnv>): boolean {
  const site = c.req.header("sec-fetch-site");
  if (site && !OWN_FETCH_SITES.includes(site)) return false;
  const origin = c.req.header("origin");
  if (!origin || origin === "null") return true;
  const host = c.req.header("host") ?? new URL(c.req.url).host;
  return URL.canParse(origin) && new URL(origin).host === host;
}

/** Whether a state-changing request names no foreign origin and carries this browser's form token. */
export async function csrfPassed(c: Context<AppEnv>): Promise<boolean> {
  if (!sameOrigin(c)) return false;
  const secret = csrfSecret(c, false);
  if (!secret) return false;
  const sent = (await c.req.parseBody())[CSRF_FIELD];
  return sent === (await sha256Hex(`${secret}|${CSRF_LABEL}`));
}
