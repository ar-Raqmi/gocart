import type { Translate } from "../../core/copy";
import type { WorkflowError } from "../../core/workflow";
import type { RequestEventRow, RequestItemRow } from "../../core/types";
import { type LedgerColumn, ledger, thumb } from "../../ui/components";
import { type SafeHtml, html } from "../../ui/html";

// One definition for every role's views (they live with the stor views, which were written first).
export { isoDate, statusMap } from "../stor/format";

/** 2026-10-22T14:15:00+08:00 -> "22/10/2026, 02:15 PTG"; the pattern and the PG/PTG words are copy. */
export function dateTime(t: Translate, iso: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!parts) return iso;
  const [, year, month, day, hours, minutes] = parts;
  const hour = Number(hours);
  const clock = `${String(hour % 12 || 12).padStart(2, "0")}:${minutes}`;
  return t("pemohon.time.datetime", { date: `${day}/${month}/${year}`, time: clock, half: t(hour < 12 ? "pemohon.time.am" : "pemohon.time.pm") });
}

export function workflowMessage(t: Translate, error: WorkflowError): string {
  return t(`workflow.error.${error.code}`, { item: error.detail });
}

/** Quantity columns of a request line, in workflow order (KEW.PS-8 columns). */
export type QtyColumn = "qty_requested" | "qty_recommended" | "qty_approved" | "qty_issued" | "qty_received";
export const ALL_QTY: QtyColumn[] = ["qty_requested", "qty_recommended", "qty_approved", "qty_issued", "qty_received"];

/** Request lines as a ledger: code, description, unit and the chosen quantity columns ("-" while still empty). */
export function itemsLedger(t: Translate, items: RequestItemRow[], columns: QtyColumn[] = ALL_QTY): SafeHtml {
  const head: LedgerColumn[] = [
    { label: t("pemohon.items.code") }, { label: t("pemohon.items.name") }, { label: t("pemohon.items.unit") },
    ...columns.map((column) => ({ label: t(`pemohon.items.${column}`), num: true })),
  ];
  const rows = items.map((item) => [
    html`<span class="ref">${item.code}</span>`, html`<span class="thumbed">${thumb(item)}${item.name}</span>`, html`<span class="muted">${item.unit}</span>`,
    ...columns.map((column) => item[column] ?? t("pemohon.items.none")),
  ]);
  return ledger(head, rows, { compact: true, empty: t("pemohon.items.empty") });
}

/** The newest event written by `action` (e.g. who confirmed receipt), if any. */
export function lastEvent(events: RequestEventRow[], action: string): RequestEventRow | undefined {
  return events.filter((event) => event.action === action).at(-1);
}
