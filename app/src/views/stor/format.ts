import type { Translate } from "../../core/copy";
import type { StatusRow, StockItemRow, TransitionRow } from "../../core/types";

/** Shared number/date helpers and data-driven groupings for the stor, pelulus and dokumen views. */

/** `2026-10-28T09:15:00+08:00` -> `2026-10-28` (the stored timestamp is already Malaysia time). */
export function isoDate(at: string): string {
  return at.slice(0, 10);
}

/** `2026-10-28T14:05:00+08:00` -> e.g. `28/10/2026, 02:05 PTG` through the copy template `fmt.datetime`. */
export function stamped(t: Translate, at: string): string {
  const [date, time = "00:00"] = at.split("T");
  const [y, m, d] = date.split("-");
  const hour = Number(time.slice(0, 2));
  const h = String(hour % 12 || 12).padStart(2, "0");
  return t("stor.fmt.datetime", { d, m, y, h, min: time.slice(3, 5), ampm: t(hour < 12 ? "stor.fmt.am" : "stor.fmt.pm") });
}

/** Sen -> `RM 12.50` through the copy template `fmt.money`. */
export function money(t: Translate, sen: number): string {
  return t("stor.fmt.money", { amount: (sen / 100).toFixed(2) });
}

export type StockLevel = "g1" | "g2" | "g3";

/** Kritikal at or under min_level, Sederhana at or under warn_level, otherwise Cukup. */
export function stockLevel(item: Pick<StockItemRow, "balance" | "min_level" | "warn_level">): StockLevel {
  if (item.balance <= item.min_level) return "g1";
  return item.balance <= item.warn_level ? "g2" : "g3";
}

export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
}

/** Statuses a role can act on with any of `actions` (straight from the transitions table). */
export function fromStatuses(transitions: TransitionRow[], role: string, actions?: string[]): string[] {
  const rows = transitions.filter((row) => row.role_code === role && row.from_status && (!actions || actions.includes(row.action)));
  return [...new Set(rows.map((row) => row.from_status as string))];
}

/** Statuses reached by `actions` of a role, e.g. where `receive` leads. */
export function toStatuses(transitions: TransitionRow[], actions: string[], role?: string): string[] {
  const rows = transitions.filter((row) => actions.includes(row.action) && (!role || row.role_code === role));
  return [...new Set(rows.map((row) => row.to_status))];
}

/** Every status reachable from `start` through the transitions graph (start included). */
export function downstream(transitions: TransitionRow[], start: string[]): string[] {
  const seen = new Set(start);
  const queue = [...start];
  for (let code = queue.shift(); code !== undefined; code = queue.shift()) {
    for (const row of transitions) {
      if (row.from_status === code && !seen.has(row.to_status)) { seen.add(row.to_status); queue.push(row.to_status); }
    }
  }
  return [...seen];
}

export function statusMap(statuses: StatusRow[]): Map<string, StatusRow> {
  return new Map(statuses.map((row) => [row.code, row]));
}
