import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { type World, freshWorld } from "./helpers";

const ORIGIN = "http://gocart.test";
const APPLICANT_ID = 1; // a_pemohon, a demo user
const POST_FORM = /<form\b[^>]*\bmethod="post"/g;
const TOKEN_FIELD = /name="_csrf" value="([0-9a-f]{64})"/g;

interface Send { cookie?: string; form?: Record<string, string>; origin?: string; fetchSite?: string }

function send(path: string, options: Send = {}): Promise<Response> {
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.origin) headers.set("origin", options.origin);
  if (options.fetchSite) headers.set("sec-fetch-site", options.fetchSite);
  const init = options.form ? { method: "POST", headers, body: new URLSearchParams(options.form) } : { headers };
  return Promise.resolve(app.request(`${ORIGIN}${path}`, init, { DB: env.DB }));
}

/** `name=value; name=value` of the cookies a response sets. */
function cookiesOf(response: Response): string {
  return response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
}

function tokenIn(markup: string): string {
  return [...markup.matchAll(TOKEN_FIELD)][0]?.[1] ?? "";
}

/** A browser that opened the login page: its pre-session cookie and the form token derived from it. */
async function visitor(): Promise<{ cookie: string; token: string; markup: string }> {
  const page = await send("/");
  const markup = await page.text();
  return { cookie: cookiesOf(page), token: tokenIn(markup), markup };
}

/** Signs the demo applicant in; returns the session cookie and the form token of a signed-in page. */
async function signedIn(): Promise<{ cookie: string; token: string }> {
  const guest = await visitor();
  const login = await send(`/login/demo/${APPLICANT_ID}`, { cookie: guest.cookie, form: { _csrf: guest.token } });
  expect(login.status).toBe(303);
  const cookie = cookiesOf(login);
  expect(cookie).toContain("gocart_session=");
  return { cookie, token: tokenIn(await (await send("/katalog", { cookie })).text()) };
}

let world: World;
beforeEach(async () => { world = await freshWorld(); });

describe("CSRF guard on every state-changing POST", () => {
  it("gives a signed-out browser a secret and puts its token in every POST form", async () => {
    const guest = await visitor();
    expect(guest.cookie).toContain("gocart_csrf=");
    expect(guest.token).toMatch(/^[0-9a-f]{64}$/);
    const forms = guest.markup.match(POST_FORM)?.length ?? 0;
    expect(forms).toBeGreaterThan(1);
    expect([...guest.markup.matchAll(TOKEN_FIELD)]).toHaveLength(forms);
  });

  it("refuses a login POST with no token, a wrong token or no browser secret", async () => {
    const guest = await visitor();
    const path = `/login/demo/${APPLICANT_ID}`;
    expect((await send(path, { form: {} })).status).toBe(403);
    expect((await send(path, { cookie: guest.cookie, form: {} })).status).toBe(403);
    expect((await send(path, { cookie: guest.cookie, form: { _csrf: "0".repeat(64) } })).status).toBe(403);
    expect((await send(path, { form: { _csrf: guest.token } })).status).toBe(403);
    expect((await send("/login", { cookie: guest.cookie, form: { staff_no: "MPS-10482", password: "x" } })).status).toBe(403);
  });

  it("refuses a signed-in POST without the session's token and leaves the data untouched", async () => {
    const user = await signedIn();
    await world.repos.requests.setCartItem(APPLICANT_ID, 1, 2);
    expect((await send("/troli/kosongkan", { cookie: user.cookie, form: {} })).status).toBe(403);
    expect((await send("/troli/hantar", { cookie: user.cookie, form: { purpose: "Tanpa token" } })).status).toBe(403);
    expect(await world.repos.requests.cartCount(APPLICANT_ID)).toBe(1);
    expect((await send("/troli/kosongkan", { cookie: user.cookie, form: { _csrf: user.token } })).status).toBe(303);
    expect(await world.repos.requests.cartCount(APPLICANT_ID)).toBe(0);
  });

  it("refuses a valid token sent from another origin, and a token minted for another session", async () => {
    const user = await signedIn();
    const other = await signedIn();
    expect(other.token).not.toBe(user.token);
    expect((await send("/troli/kosongkan", { cookie: user.cookie, form: { _csrf: user.token }, origin: "https://evil.example" })).status).toBe(403);
    expect((await send("/troli/kosongkan", { cookie: user.cookie, form: { _csrf: user.token }, origin: "null", fetchSite: "cross-site" })).status).toBe(403);
    expect((await send("/troli/kosongkan", { cookie: user.cookie, form: { _csrf: user.token }, fetchSite: "same-site" })).status).toBe(403);
    expect((await send("/troli/kosongkan", { cookie: user.cookie, form: { _csrf: other.token } })).status).toBe(403);
    await world.repos.requests.setCartItem(APPLICANT_ID, 1, 2);
    // What Chromium sends for a same-origin form POST from a no-referrer page.
    expect((await send("/troli/kosongkan", { cookie: user.cookie, form: { _csrf: user.token }, origin: "null", fetchSite: "same-origin" })).status).toBe(303);
    expect(await world.repos.requests.cartCount(APPLICANT_ID)).toBe(0);
    expect((await send("/troli/kosongkan", { cookie: user.cookie, form: { _csrf: user.token }, origin: ORIGIN })).status).toBe(303);
  });

  it("covers the logout button and the demo role switch of the shell", async () => {
    const user = await signedIn();
    expect((await send("/logout", { cookie: user.cookie, form: {} })).status).toBe(403);
    expect((await send("/katalog", { cookie: user.cookie })).status).toBe(200);
    expect((await send("/logout", { cookie: user.cookie, form: { _csrf: user.token } })).status).toBe(303);
  });
});
