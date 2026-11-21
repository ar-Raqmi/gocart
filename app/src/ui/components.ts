import type { Translate } from "../core/copy";
import type { Paged } from "../core/paging";
import type { StatusRow, StockItemRow, WorkflowStepRow } from "../core/types";
import { type HtmlValue, type SafeHtml, html } from "./html";
import { icon } from "./icons";

const TOKEN = /^[a-z0-9-]+$/;
/** Glyph inside a stamp, by stamp_style (the shape vocabulary of kit.css `.ss-*`). */
const STAMP_GLYPHS: Record<string, string> = { lulus: "check", tolak: "x" };

/** Status stamp: shape from statuses.stamp_style, colour from statuses.color_token (a theme token name). */
export function stamp(status: StatusRow | undefined, extra = ""): SafeHtml {
  if (!status) return html``;
  const token = TOKEN.test(status.color_token) ? status.color_token : "ink";
  const style = TOKEN.test(status.stamp_style) ? status.stamp_style : "semakan";
  return html`<span class="stamp ss-${style} ${extra}" style="--c:var(--${token});--t:var(--${token}-tint)">${icon(STAMP_GLYPHS[style] ?? "")}${status.label}</span>`;
}

export interface PageHead { title: string; action?: HtmlValue; titleHidden?: boolean }

export function pageHead(head: PageHead): SafeHtml {
  if (head.titleHidden) return html`<h1 class="sr-only">${head.title}</h1>`;
  return html`<div class="pagehead"><h1 class="h1">${head.title}</h1><div>${head.action}</div></div>`;
}

export type SealTone = "" | "red" | "green" | "brass";

/** Marginal notice: seal disc + title + text. */
export function note(iconName: string, title: string, text: HtmlValue, tone: SealTone = ""): SafeHtml {
  return html`<div class="note"><div class="seal ${tone}">${icon(iconName, "lg")}</div><div><div class="h3">${title}</div><p>${text}</p></div></div>`;
}

export interface LedgerColumn { label: string; num?: boolean }

/** Ledger table; each row is one cell value per column (use html`` for rich cells). */
export function ledger(columns: LedgerColumn[], rows: HtmlValue[][], options: { compact?: boolean; empty?: string; className?: string } = {}): SafeHtml {
  const cls = (column: LedgerColumn) => (column.num ? "num" : "");
  const body = rows.length
    ? rows.map((cells) => html`<tr>${cells.map((cell, i) => html`<td class="${cls(columns[i])}">${cell}</td>`)}</tr>`)
    : html`<tr><td class="muted" colspan="${columns.length}">${options.empty ?? ""}</td></tr>`;
  return tableScroll(html`<table class="${["ledger", options.compact && "compact", options.className].filter(Boolean).join(" ")}"><thead><tr>${columns.map((column) => html`<th class="${cls(column)}">${column.label}</th>`)}</tr></thead><tbody>${body}</tbody></table>`);
}

/**
 * Every data table sits in one of these: on a narrow window the table scrolls sideways inside it (app.js adds the
 * edge fade and makes it keyboard-scrollable when it actually overflows), so the page itself never does.
 */
export function tableScroll(table: HtmlValue): SafeHtml {
  return html`<div class="table-scroll">${table}</div>`;
}

/** `details`: rows between the unit line and the action row (e.g. colour and specification). */
export interface PlateOptions { action?: HtmlValue; details?: HtmlValue; inCart?: boolean }

/** Catalogue plate; the photo is streamed from R2 through /media/<image_key>. */
export function plate(item: StockItemRow, options: PlateOptions = {}): SafeHtml {
  const picture = item.image_key
    ? html`<img src="/media/${item.image_key}" alt="" loading="lazy">`
    : html`<span class="plate-blank">${icon("boxes", "lg")}</span>`;
  return html`<article class="plate ${options.inCart ? "in-cart" : ""}">
  <div class="plate-top"><span class="plate-no">${item.code}</span><span class="plate-cat">${item.category_name}</span></div>
  <span class="tick">${icon("check")}</span>
  <div class="plate-img">${picture}</div>
  <h3 class="plate-name">${item.name}</h3>
  <p class="plate-unit"><b>${item.unit}</b></p>
  ${options.details ? html`<div class="plate-details">${options.details}</div>` : ""}
  <div class="plate-act">${options.action}</div>
</article>`;
}

function trackerCell(step: WorkflowStepRow, state: string): SafeHtml {
  const mark = state === "done" ? icon("check", "sm") : String(step.no);
  return html`<div class="tk ${state}"><span class="n">${mark}</span><div class="t">${step.title}</div></div>`;
}

/**
 * Folio tracker built from workflow_steps. The status row places the request: steps before statuses.step_no are done,
 * that step is current; a terminal status on the last step completes the row, a terminal status earlier halts it there.
 */
export function tracker(steps: WorkflowStepRow[], status: StatusRow | undefined, options: { mini?: boolean } = {}): SafeHtml {
  const last = steps.at(-1)?.no ?? 0;
  const at = status?.step_no ?? 0;
  const complete = Boolean(status?.is_terminal) && at >= last;
  const halted = Boolean(status?.is_terminal) && !complete;
  const stateOf = (no: number) => (complete || no < at ? "done" : no > at ? "" : halted ? "rejected" : "current");
  return html`<div class="tracker ${options.mini ? "mini" : ""}">
  <div class="tracker-row ${complete ? "all-done" : ""}" style="--steps:${steps.length}">${steps.map((step) => trackerCell(step, stateOf(step.no)))}</div>
</div>`;
}

/** Small stock photo (a box icon when the item has none); `qty` adds a count badge for "how many to take". */
export function thumb(item: { image_key: string | null; name: string }, qty?: number | null): SafeHtml {
  const picture = item.image_key ? html`<img src="/media/${item.image_key}" alt="" loading="lazy">` : icon("boxes", "sm");
  return html`<span class="thumb" title="${item.name}">${picture}${qty ? html`<b>${qty}</b>` : ""}</span>`;
}

/** "Sebelum  2 / 5  Seterusnya"; nothing at all while everything fits on one page. */
export function pager(t: Translate, paged: Paged<unknown>, href: (page: number) => string): SafeHtml {
  if (paged.pages <= 1) return html``;
  const step = (label: string, target: number, enabled: boolean) =>
    enabled ? html`<a class="pg" href="${href(target)}">${label}</a>` : html`<span class="pg is-off" aria-disabled="true">${label}</span>`;
  return html`<nav class="pager" aria-label="${t("ui.pager.label")}">${step(t("ui.pager.prev"), paged.page - 1, paged.page > 1)}<span class="pg-now">${t("ui.pager.of", { page: paged.page, pages: paged.pages })}</span>${step(t("ui.pager.next"), paged.page + 1, paged.page < paged.pages)}</nav>`;
}

/** Masthead cart button with its count badge (pemohon pages pass it as `mastAction`). */
export function cartButton(t: Translate, count: number, href = "/troli"): SafeHtml {
  return html`<a class="cartbtn" href="${href}">${icon("cart")}<span class="sr-only">${t("shell.cart")}</span><span class="badge" data-cart-count>${count}</span><span class="sr-only">${t("shell.cart.count")}</span></a>`;
}

export interface Flash { kind: "ok" | "error"; text: string }

export function flashBanner(flash: Flash | null): SafeHtml {
  if (!flash) return html``;
  const ok = flash.kind === "ok";
  return html`<div class="flash ${ok ? "flash-ok" : "flash-error"}" role="status">${icon(ok ? "check" : "alert")}<span>${flash.text}</span></div>`;
}
