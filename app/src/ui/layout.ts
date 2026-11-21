import type { Translate } from "../core/copy";
import type { NavItemRow, RoleRow, UserRow } from "../core/types";
import { type Flash, flashBanner } from "./components";
import { type HtmlValue, type SafeHtml, html, raw } from "./html";
import { icon } from "./icons";

/** Everything the shell needs besides the page itself; built by ui/pages.ts from the request context. */
export interface ShellData {
  t: Translate; settings: Map<string, string>; themeCss: string; user: UserRow; nav: NavItemRow[]; roles: RoleRow[];
  demoUsers: UserRow[]; path: string; flash: Flash | null;
}
export interface Page { title: string; body: HtmlValue; mastAction?: HtmlValue; sheetClass?: string; stylesheets?: string[] }

export function logoUrl(settings: Map<string, string>): string {
  return `/media/${settings.get("logo") ?? ""}`;
}

/** "GoCart" -> Go<em>Cart</em>: the second capitalised word of the app name is set in italic ink. */
export function wordmark(name: string): SafeHtml {
  const parts = /^([A-Z][a-z]+)([A-Z].*)$/.exec(name);
  return parts ? html`${parts[1]}<em>${parts[2]}</em>` : html`${name}`;
}

/** Shared <head>; theme tokens are inlined so an admin colour edit shows on the next page load. */
export function documentHead(title: string, themeCss: string, stylesheets: string[] = []): SafeHtml {
  return html`<!doctype html>
<html lang="ms">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="/assets/kit.css">
${stylesheets.map((href) => html`<link rel="stylesheet" href="${href}">`)}
<style>${raw(themeCss)}</style>
</head>`;
}

/** Demo strip: one-click switch between the first demo user of each role (only rendered in demo mode). */
function simbar(data: ShellData): SafeHtml {
  if (!data.demoUsers.length) return html``;
  const tabs = data.roles.map((role) => {
    const demo = data.demoUsers.find((user) => user.role_code === role.code);
    if (!demo) return "";
    const active = role.code === data.user.role_code ? "is-active" : "";
    const glyph = data.nav.find((item) => item.role_code === role.code)?.icon ?? "user";
    return html`<form method="post" action="/login/demo/${demo.id}"><button class="role ${active}" type="submit">${icon(glyph, "sm")}${data.t(role.label_key)}</button></form>`;
  });
  return html`<div class="simbar"><div class="roles">${tabs}</div></div>`;
}

function masthead(data: ShellData, mastAction: HtmlValue): SafeHtml {
  const { t, settings, user } = data;
  return html`<header class="masthead">
  <img class="crest" src="${logoUrl(settings)}" alt="">
  <div class="wordmark"><span class="go">${wordmark(settings.get("app_name") ?? "")}</span></div>
  <div class="mast-end">
    ${mastAction}
    <div class="usercard" title="${user.title} · ${user.department_name}"><div class="av">${icon("user")}</div><span class="nm">${user.name}</span></div>
    <form method="post" action="/logout"><button class="logout" type="submit" title="${t("shell.logout.title")}" aria-label="${t("shell.logout.title")}">${icon("logout")}</button></form>
  </div>
</header>`;
}

/** Stylesheet of the role pages; every shell page links it after kit.css. */
const PAGES_CSS = "/assets/pages.css";

/** Length of the longest prefix of `path` among the entry's own path and its extra `also` prefixes (0 = no match). */
function matchLength(item: NavItemRow, path: string): number {
  const prefixes = [item.path, ...item.also.split(/\s+/).filter(Boolean)];
  return Math.max(0, ...prefixes.filter((prefix) => path === prefix || path.startsWith(`${prefix}/`)).map((prefix) => prefix.length));
}

/** The nav entry with the longest prefix of the current path (its own path or one of nav_items.also). */
export function activeNav(items: NavItemRow[], path: string): NavItemRow | undefined {
  return items.map((item) => ({ item, length: matchLength(item, path) })).filter((match) => match.length > 0).sort((a, b) => b.length - a.length)[0]?.item;
}

function rail(data: ShellData): SafeHtml {
  const { t, user } = data;
  const items = data.nav.filter((item) => item.role_code === user.role_code);
  const active = activeNav(items, data.path);
  const tabs = items.map((item, index) =>
    html`<a class="itab ${item === active ? "is-active" : ""}" href="${item.path}"><span class="ix">${index + 1}</span><span>${t(item.label_key)}</span></a>`);
  return html`<aside class="rail"><nav>${tabs}</nav></aside>`;
}

function footer(data: ShellData): SafeHtml {
  return html`<footer class="foot">${data.settings.get("copyright")}</footer>`;
}

/** The signed-in shell of design A: demo strip, masthead, rail + folio sheet, footer. */
export function layout(data: ShellData, page: Page): SafeHtml {
  return html`${documentHead(`${page.title} · ${data.settings.get("app_name") ?? ""}`, data.themeCss, [PAGES_CSS, ...(page.stylesheets ?? [])])}
<body data-error-text="${data.t("ui.toast.error")}" data-scroll-label="${data.t("ui.table.scroll")}">
${simbar(data)}
${masthead(data, page.mastAction)}
<div class="frame">
${rail(data)}
<main class="sheet ${page.sheetClass ?? ""}">
${flashBanner(data.flash)}
${page.body}
</main>
</div>
${footer(data)}
<div class="toasts" role="status" aria-live="polite" data-toasts></div>
<script src="/assets/app.js" defer></script>
</body>
</html>
`;
}
