import type { Translate } from "../../core/copy";
import type { EventTime } from "../../core/repos/kpi-repo";
import type { KpiRow, StageBaselineRow } from "../../core/types";

const HOUR_MS = 3_600_000;
type Span = [from: string, to: string];

/** The whole journey a request is timed over (the stage spans themselves are data: stage_baselines.from_action/to_action). */
const WHOLE: Span = ["submit", "receive"];
const PAPERLESS_TRAIL = ["submit", "approve", "receive"];

export interface StageBar { label: string; manual: number; measured: number | null }
export interface KpiCard { row: KpiRow; value: string; detail: string; tone: "buku" | "meterai" | "tembaga" }
export interface KpiInput { kpis: KpiRow[]; baselines: StageBaselineRow[]; events: EventTime[]; requestCount: number; t: Translate }
interface Measure { value: number; detail: string }

export function hours(value: number): string {
  return String(Number(value.toFixed(1)));
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function percentIn(text: string | null): number | null {
  const match = /(\d+(?:[.,]\d+)?)\s*%/.exec(text ?? "");
  return match ? Number(match[1].replace(",", ".")) : null;
}

/** First time each action happened on each request, from request_events. */
class Timeline {
  private readonly byRequest = new Map<number, Map<string, number>>();

  constructor(events: EventTime[]) {
    for (const event of events) {
      const actions = this.byRequest.get(event.request_id) ?? new Map<string, number>();
      if (!actions.has(event.action)) actions.set(event.action, Date.parse(event.at));
      this.byRequest.set(event.request_id, actions);
    }
  }

  durations([from, to]: Span): number[] {
    return [...this.byRequest.values()].flatMap((actions) => {
      const start = actions.get(from);
      const end = actions.get(to);
      return start !== undefined && end !== undefined && end >= start ? [(end - start) / HOUR_MS] : [];
    });
  }

  count(predicate: (actions: Map<string, number>) => boolean): number {
    return [...this.byRequest.values()].filter(predicate).length;
  }
}

/** KPI cards and the manual-vs-GoCart chart, computed from real request_events against stage_baselines. */
export class KpiBoard {
  private readonly timeline: Timeline;
  private readonly formulas: Record<string, () => Measure | null> = {
    masa_proses: () => this.reduction(this.total()),
    masa_kelulusan: () => this.reduction(this.stageEndingWith("approve")),
    rekod_digital: () => this.share(this.timeline.count((actions) => actions.has("submit")), this.input.requestCount, "admin.kpi.detail.records"),
    borang_fizikal: () => this.share(this.timeline.count((actions) => PAPERLESS_TRAIL.every((action) => actions.has(action))),
      this.timeline.count((actions) => actions.has("receive")), "admin.kpi.detail.paperless"),
  };

  constructor(private readonly input: KpiInput) {
    this.timeline = new Timeline(input.events);
  }

  stageBars(): StageBar[] {
    return this.input.baselines.map((row) => ({ label: this.input.t(row.label_key), manual: row.manual_hours, measured: this.measured(row) }));
  }

  /** Average hours between the stage's two actions; null when the row names no span (e.g. filling the cart keeps no start time). */
  private measured(row: StageBaselineRow): number | null {
    return row.from_action && row.to_action ? average(this.timeline.durations([row.from_action, row.to_action])) : null;
  }

  total(): StageBar {
    const manual = this.input.baselines.reduce((sum, row) => sum + row.manual_hours, 0);
    return { label: this.input.t("admin.chart.total"), manual, measured: average(this.timeline.durations(WHOLE)) };
  }

  private stageEndingWith(action: string): StageBar | null {
    const index = this.input.baselines.findIndex((row) => row.from_action && row.to_action === action);
    return index < 0 ? null : this.stageBars()[index];
  }

  private reduction(bar: StageBar | null): Measure | null {
    if (!bar || bar.measured === null || bar.manual <= 0) return null;
    const value = Math.max(0, (1 - bar.measured / bar.manual) * 100);
    return { value, detail: this.input.t("admin.kpi.detail.hours", { before: hours(bar.manual), after: hours(bar.measured) }) };
  }

  private share(part: number, whole: number, key: string): Measure | null {
    return whole ? { value: (part / whole) * 100, detail: this.input.t(key, { n: part, total: whole }) } : null;
  }

  cards(): KpiCard[] {
    return this.input.kpis.map((row) => this.card(row));
  }

  private card(row: KpiRow): KpiCard {
    const { t } = this.input;
    const measure = row.mode === "computed" ? this.formulas[row.code]?.() ?? null : null;
    const value = row.mode === "manual" ? row.manual_value ?? "" : measure ? `${hours(measure.value)}%` : "—";
    const detail = measure?.detail ?? (row.mode === "manual" ? t(row.note_key) : t(this.formulas[row.code] ? "admin.kpi.nodata" : "admin.kpi.noformula"));
    const reached = percentIn(value);
    const target = percentIn(row.target);
    const tone = reached === null || target === null ? "tembaga" : reached >= target ? "buku" : "meterai";
    return { row, value, detail, tone };
  }
}
