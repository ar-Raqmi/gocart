import type { Translate } from "../../core/copy";
import type { RequestEventRow, RequestItemRow, RequestRow, StatusRow, TransitionRow } from "../../core/types";
import { type LedgerColumn, ledger, stamp, thumb } from "../../ui/components";
import { type ButtonVariant, button, field, input, linkButton, modalPage } from "../../ui/forms";
import { type HtmlValue, type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";
import { isoDate, stamped } from "./format";

// Building blocks shared by the Stor and Pelulus request pages.

/** Look of an action button by its workflow action code (the only code-level vocabulary). */
const ACTION_LOOK: Record<string, { variant: ButtonVariant; icon: string }> = {
  review: { variant: "primary", icon: "send" },
  approve: { variant: "buku", icon: "check" },
  reject: { variant: "seal", icon: "x" },
  mark_processing: { variant: "ghost", icon: "truck" },
  prepare: { variant: "primary", icon: "qr" },
};
const DEFAULT_LOOK = { variant: "primary", icon: "arrow" } satisfies { variant: ButtonVariant; icon: string };

/** Submit button that posts the surrounding form to `<base>/<action>`. */
export function actionButton(t: Translate, base: string, transition: TransitionRow): SafeHtml {
  const look = ACTION_LOOK[transition.action] ?? DEFAULT_LOOK;
  return button(t(transition.label_key), { ...look, formaction: `${base}/${transition.action}`, action: transition.action });
}

/** Applicant + status block (`.dgrid`). */
export function requestHead(t: Translate, request: RequestRow, status: StatusRow | undefined): SafeHtml {
  const staff = request.applicant_staff_no ? html` <span class="mono muted small">(${request.applicant_staff_no})</span>` : "";
  return html`<div class="dgrid">
  <div><span class="micro">${t("stor.detail.applicant")}</span><div class="nm"><span>${request.applicant_name}</span>${staff}</div><div class="small">${request.applicant_title}</div><div class="small muted">${request.department_name}</div></div>
  <div><span class="micro">${t("stor.detail.status")}</span><div class="detail-stamp">${stamp(status, "lg")}</div><div class="small"><span class="muted">${t("stor.detail.date")}</span> <span class="mono">${isoDate(request.created_at)}</span></div></div>
</div>
<div class="tuj"><h4 class="micro">${t("stor.detail.purpose")}</h4><p class="marg">${request.purpose}</p></div>`;
}

export interface ItemColumn { label: string; num?: boolean; cell: (item: RequestItemRow) => HtmlValue }

/** Item ledger with caller-chosen columns; code and description always lead. */
export function itemsTable(t: Translate, items: RequestItemRow[], columns: ItemColumn[]): SafeHtml {
  const head: LedgerColumn[] = [{ label: t("stor.detail.col.code") }, { label: t("stor.detail.col.item") }, ...columns];
  const rows = items.map((item) => [
    html`<span class="ref">${item.code}</span>`,
    html`<span class="thumbed">${thumb(item)}<span>${item.name} <span class="muted">(${item.unit})</span></span></span>`,
    ...columns.map((column) => column.cell(item)),
  ]);
  return ledger(head, rows, { compact: true, className: "cmp" });
}

export function qty(value: number | null | undefined, cls = ""): SafeHtml {
  return value === null || value === undefined ? html`<span class="mono pend">-</span>` : html`<span class="mono ${cls}">${value}</span>`;
}

/** Signed annotation (`.annot`) for one workflow event. */
export function eventNote(t: Translate, event: RequestEventRow, status: StatusRow | undefined): SafeHtml {
  return html`<div class="annot"><div>
  <div class="who">${t("stor.detail.event.who", { status: status?.label ?? event.to_status, actor: event.actor_name ?? "" })}</div>
  ${event.note ? html`<div class="what">${event.note}</div>` : ""}<span class="when">${stamped(t, event.at)}</span></div></div>`;
}

/** Full history, newest last, as signed annotations. */
export function history(t: Translate, events: RequestEventRow[], statuses: Map<string, StatusRow>): SafeHtml {
  if (!events.length) return html``;
  return html`<section class="hist"><h4 class="micro">${t("stor.detail.history")}</h4>${events.map((event) => eventNote(t, event, statuses.get(event.to_status)))}</section>`;
}

export interface NoteFoot { t: Translate; base: string; transitions: TransitionRow[]; label: string; placeholder: string; note: string; layout: "notes-foot" | "sigrow" }

/** Modal footer: one note field + one button per allowed transition. */
export function actionFoot(foot: NoteFoot): SafeHtml {
  if (!foot.transitions.length) return html``;
  const required = foot.transitions.some((row) => row.needs_note);
  const control = input({ name: "note", value: foot.note, placeholder: foot.placeholder, icon: foot.layout === "sigrow" ? "edit" : undefined });
  return html`<div class="${foot.layout}">${field(foot.label, control, { required })}<div class="row">${foot.transitions.map((row) => actionButton(foot.t, foot.base, row))}</div></div>`;
}

export interface RequestLedger { t: Translate; prefix: string; requests: RequestRow[]; statuses: Map<string, StatusRow>; actions: (request: RequestRow) => HtmlValue }

/** Queue ledger of requests: ref, applicant (department beneath), date, status stamp only when the queue mixes statuses, actions. Labels are `<prefix>.col.*`, `<prefix>.empty`. */
export function requestLedger(view: RequestLedger): SafeHtml {
  const mixed = new Set(view.requests.map((request) => request.status)).size > 1;
  const columns = ["ref", "applicant", "date", ...(mixed ? ["status"] : []), "action"].map((key) => ({ label: key === "action" ? "" : view.t(`${view.prefix}.col.${key}`) }));
  const rows = view.requests.map((request) => [
    html`<span class="ref">${request.ref_no}</span>`, html`<strong>${request.applicant_name}</strong><div class="small muted">${request.department_name}</div>`,
    html`<span class="mono">${isoDate(request.created_at)}</span>`, ...(mixed ? [stamp(view.statuses.get(request.status))] : []), html`<div class="acts">${view.actions(request)}</div>`,
  ]);
  return html`<div class="rq-ledger">${ledger(columns, rows, { empty: view.t(`${view.prefix}.empty`) })}</div>`;
}

export interface DetailModal { t: Translate; request: RequestRow; base: string; actions: TransitionRow[]; back: string; body: HtmlValue; foot: HtmlValue }

/** Request detail modal-as-page wrapped in one form; buttons post to `<base>/<action>`, read-only pages offer the KEW.PS-8. */
export function detailModal(view: DetailModal): SafeHtml {
  const { t, request } = view;
  const foot = view.actions.length ? view.foot : linkButton(`/dokumen/kewps8/${request.id}`, t("stor.detail.kewps8"), { variant: "ghost", icon: "printer" });
  const modal = modalPage({ title: t("stor.detail.title", { ref: request.ref_no }), body: view.body, foot, closeHref: view.back, closeLabel: t("stor.detail.close"), width: 1000 });
  return html`<form method="post" action="${view.base}/${view.actions[0]?.action ?? ""}">${modal}</form>`;
}

export function formError(message: string): SafeHtml {
  return message ? html`<p class="form-error" role="alert">${icon("alert")}<span>${message}</span></p>` : html``;
}
