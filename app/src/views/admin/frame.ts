import type { Translate } from "../../core/copy";
import { pageHead } from "../../ui/components";
import { button } from "../../ui/forms";
import { icon } from "../../ui/icons";
import { type HtmlValue, type SafeHtml, html } from "../../ui/html";
import { ADMIN_SECTIONS, type AdminSection } from "./schema";

/** What every admin view needs besides its data. */
export interface AdminView { t: Translate; path: string }

function sectionOf(path: string): AdminSection | undefined {
  const within = (link: string) => path === link || path.startsWith(`${link}/`);
  return ADMIN_SECTIONS.find((section) => section.links?.some((link) => within(link.path)))
    ?? ADMIN_SECTIONS.filter((section) => within(section.path)).sort((a, b) => b.path.length - a.path.length)[0];
}

/** The tables of the open section; the sections themselves are the left rail (nav_items). */
export function adminLinks(view: AdminView): SafeHtml {
  const { t, path } = view;
  const links = sectionOf(path)?.links?.map((link) =>
    html`<a class="ad-link ${path === link.path || path.startsWith(`${link.path}/`) ? "is-on" : ""}" href="${link.path}">${t(link.label)}</a>`);
  return links ? html`<nav class="ad-links">${links}</nav>` : html``;
}

export interface SearchBar { q: string; placeholder: string; count: string; extra?: HtmlValue }

/** GET filter bar shared by every admin list: search box, extra filters, submit, record count. */
export function searchBar(view: AdminView, bar: SearchBar): SafeHtml {
  return html`<form class="ad-search" method="get"><span class="input-icon">${icon("search")}<input class="input" type="search" name="q" value="${bar.q}" placeholder="${bar.placeholder}"></span>
${bar.extra}${button(view.t("admin.search.go"), { size: "sm" })}<span class="small muted">${bar.count}</span></form>`;
}

export interface AdminHead { title: string; action?: HtmlValue }

/** Page head + section links, the top of every admin page except the dashboard banner. */
export function adminTop(view: AdminView, head: AdminHead): SafeHtml {
  return html`${pageHead({ title: head.title, action: head.action })}${adminLinks(view)}`;
}

/** The query string of the current list state with one parameter changed. */
export function withQuery(params: Record<string, string | undefined>, change: Record<string, string>): string {
  const merged = { ...params, ...change };
  const search = new URLSearchParams(Object.entries(merged).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return `?${search.toString()}`;
}
