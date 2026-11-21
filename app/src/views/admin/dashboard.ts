import type { AuditRow, StatusRow } from "../../core/types";
import { linkButton } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";
import type { AdminView } from "./frame";
import { type KpiCard, type StageBar, hours } from "./kpi";

// Design 16 (admin KIK dashboard): banner with dev cost, KPI cards, manual-vs-GoCart bars, status donut, audit log.

export interface DashboardModel {
  settings: Map<string, string>; cards: KpiCard[]; bars: StageBar[]; total: StageBar;
  statuses: StatusRow[]; counts: Map<string, number>; audit: AuditRow[]; logo: string;
}

const TOKEN = /^[a-z0-9-]+$/;
const LABEL_W = 130;
const BAR_W = 380;
const ROW_H = 56;

function banner(view: AdminView, settings: Map<string, string>): SafeHtml {
  const { t } = view;
  return html`<section class="kban"><h1>${t("admin.dash.title")}</h1>
<div class="rm"><div class="v">${settings.get("dev_cost")}</div><div class="k">${settings.get("dev_cost_label")}</div></div></section>`;
}

function kpiCard(view: AdminView, card: KpiCard, index: number): SafeHtml {
  const { t } = view;
  return html`<div class="kpi" style="--c:var(--${card.tone})"><span class="micro">${index + 1}. ${t(card.row.label_key)}</span>
<div class="v"><b>${card.value}</b></div>
<div class="tg"><span class="micro">${t("admin.kpi.target")}</span> ${card.row.target}</div>
<div class="d">${icon(card.tone === "buku" ? "check" : "chart", "sm")}<span>${card.detail}</span></div></div>`;
}

function barPair(bar: StageBar, y: number, scale: number, na: string, big = false): SafeHtml {
  const h = big ? 18 : 13;
  const manualW = bar.manual * scale;
  const measured = bar.measured === null ? null : Math.max(bar.measured * scale, 2);
  const label = html`<text class="${big ? "lbl-total" : "lbl"}" x="0" y="${y + h + 3}">${bar.label}</text>`;
  const manual = manualW > 0 ? html`<rect class="b-man" x="${LABEL_W}" y="${y}" width="${manualW.toFixed(1)}" height="${h}"/>` : html`<path class="b-zero" d="M${LABEL_W} ${y}v${h}"/>`;
  const go = measured === null ? html`<text class="v-na" x="${LABEL_W + 8}" y="${y + h * 2 + 1}">${na}</text>` : html`<rect class="b-go" x="${LABEL_W}" y="${y + h + 4}" width="${measured.toFixed(1)}" height="${h}"/>`;
  const goText = measured === null ? "" : html`<text class="v-go" x="${(LABEL_W + measured + 8).toFixed(1)}" y="${y + h * 2 + 1}">${hours(bar.measured as number)}</text>`;
  return html`${label}${manual}<text class="v-man" x="${(LABEL_W + manualW + 8).toFixed(1)}" y="${y + h - 2}">${hours(bar.manual)}</text>${go}${goText}`;
}

/** Horizontal paired bars, labelled directly (no axis): hatched = manual baseline, solid = measured GoCart average. */
export function timeChart(view: AdminView, bars: StageBar[], total: StageBar): SafeHtml {
  const scale = total.manual > 0 ? BAR_W / total.manual : 0;
  const ruleY = bars.length * ROW_H + 8;
  const height = ruleY + 52;
  return html`<svg class="ad-chart" viewBox="0 0 560 ${height}" width="100%" role="img" aria-label="${view.t("admin.chart.time")}">
<defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="h-bg" width="5" height="5"/><path class="h-ln" d="M0 0v5"/></pattern></defs>
<path class="axis" d="M${LABEL_W} 0V${height}"/>
${bars.map((bar, i) => barPair(bar, i * ROW_H + 6, scale, view.t("admin.chart.na")))}
<path class="total-rule" d="M0 ${ruleY}H560M0 ${ruleY + 4}H560"/>
${barPair(total, ruleY + 10, scale, view.t("admin.chart.na"), true)}
</svg>`;
}

function arc(start: number, end: number): string {
  const point = (angle: number) => [100 + 74 * Math.sin(angle), 100 - 74 * Math.cos(angle)].map((n) => n.toFixed(2)).join(" ");
  return `M${point(start)}A74 74 0 ${end - start > Math.PI ? 1 : 0} 1 ${point(end)}`;
}

function donut(model: DashboardModel, view: AdminView): SafeHtml {
  const total = [...model.counts.values()].reduce((sum, n) => sum + n, 0);
  const gap = 0.025;
  let angle = 0;
  const arcs = model.statuses.map((status) => {
    const n = model.counts.get(status.code) ?? 0;
    const token = TOKEN.test(status.color_token) ? status.color_token : "ink";
    const sweep = total ? (n / total) * Math.PI * 2 : 0;
    const start = angle;
    angle += sweep;
    if (!n) return "";
    if (n === total) return html`<circle cx="100" cy="100" r="74" fill="none" stroke-width="30" style="stroke:var(--${token})"/>`;
    return html`<path d="${arc(start + gap, start + sweep - gap)}" fill="none" stroke-width="30" style="stroke:var(--${token})"/>`;
  });
  const legend = model.statuses.map((status) => {
    const n = model.counts.get(status.code) ?? 0;
    return html`<div class="${n ? "" : "z"}"><i style="background:var(--${TOKEN.test(status.color_token) ? status.color_token : "ink"})"></i><span>${status.label}</span><b>${n}</b></div>`;
  });
  return html`<div class="donut"><svg viewBox="0 0 200 200" width="200" height="200" role="img" aria-label="${view.t("admin.chart.status")}"><circle class="ring" cx="100" cy="100" r="74" fill="none" stroke-width="30"/>${arcs}
<circle class="ring-in" cx="100" cy="100" r="52" fill="none" stroke-dasharray="1 3"/><image href="${model.logo}" x="74" y="72" width="52" height="56" opacity=".55"/></svg><div class="dleg">${legend}</div></div>`;
}

export function auditLog(rows: AuditRow[]): SafeHtml {
  return html`<div class="log">${rows.map((row) => html`<div class="e"><div><span class="u">${row.actor_name ?? "—"}</span><span>:</span> <span class="muted">${row.action}</span>${row.detail ? html` <span class="small ad-detail">(${row.detail})</span>` : ""}</div><span class="t">${row.at.slice(0, 19).replace("T", " ")}</span></div>`)}</div>`;
}

export function dashboardPage(view: AdminView, model: DashboardModel): SafeHtml {
  const { t } = view;
  return html`${banner(view, model.settings)}
<div class="kpis" style="--n:${Math.max(model.cards.length, 1)}">${model.cards.map((card, i) => kpiCard(view, card, i))}</div>
<div class="charts">
  <div class="chart"><div class="ch"><span class="t">${icon("clock", "sm")}${t("admin.chart.time")}</span><span class="u">${t("admin.chart.unit")}</span></div>
    <div class="key"><span><i class="m"></i>${t("admin.chart.manual")}</span><span><i class="g"></i>${t("admin.chart.gocart")}</span></div>${timeChart(view, model.bars, model.total)}</div>
  <div class="chart"><div class="ch"><span class="t">${icon("chart", "sm")}${t("admin.chart.status")}</span><span class="u">${t("admin.chart.live")}</span></div>${donut(model, view)}</div>
</div>
<section class="audit"><h3>${icon("shield", "sm")}${t("admin.audit.recent")}</h3>${auditLog(model.audit)}
<p class="ad-more">${linkButton("/admin/audit", t("admin.audit.all"), { variant: "quiet", icon: "arrow" })}</p></section>`;
}
