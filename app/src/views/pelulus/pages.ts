import type { Translate } from "../../core/copy";
import { type Paged, pageLinks } from "../../core/paging";
import type { RequestEventRow, RequestItemRow, RequestRow, StatusRow, TransitionRow, WorkflowStepRow } from "../../core/types";
import { pageHead, pager, stamp, tracker } from "../../ui/components";
import { linkButton } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";
import { isoDate, percent } from "../stor/format";
import { type ItemColumn, actionFoot, formError, history, itemsTable, qty, requestHead, requestLedger, detailModal } from "../stor/parts";

// /kelulusan (designs 12 + 13), /kelulusan/selesai (decided requests) and /kelulusan/:id (design 12 modal as a page).

export interface Case { request: RequestRow; items: RequestItemRow[]; events: RequestEventRow[] }

function requestedCell(item: RequestItemRow): SafeHtml {
  const cut = item.qty_recommended !== null && item.qty_recommended < item.qty_requested;
  return qty(item.qty_requested, cut ? "cut" : "");
}

function recommendedCell(item: RequestItemRow): SafeHtml {
  if (item.qty_recommended === null) return qty(null);
  const top = Math.max(item.qty_requested, item.qty_recommended);
  return html`${qty(item.qty_recommended, "syr")}<span class="ladder"><i style="height:${percent(item.qty_requested, top)}%"></i><i class="r" style="height:${percent(item.qty_recommended, top)}%"></i></span>`;
}

/** Item columns of the decision page; approved and issued appear once some item has a value, so a pending request shows no dash columns. */
function compareColumns(t: Translate, items: RequestItemRow[]): ItemColumn[] {
  const columns: ItemColumn[] = [
    { label: t("stor.detail.col.requested"), num: true, cell: requestedCell },
    { label: t("stor.detail.col.recommended"), num: true, cell: recommendedCell },
  ];
  const approved: ItemColumn = { label: t("stor.detail.col.approved"), num: true, cell: (item) => qty(item.qty_approved, "lul") };
  const issued: ItemColumn = { label: t("stor.detail.col.issued"), num: true, cell: (item) => qty(item.qty_issued) };
  return [...columns, ...(items.some((item) => item.qty_approved !== null) ? [approved] : []), ...(items.some((item) => item.qty_issued !== null) ? [issued] : [])];
}

/** One decided request: who and when, its roadmap; the full details are one click away. */
function filed(t: Translate, request: RequestRow, statuses: Map<string, StatusRow>, steps: WorkflowStepRow[]): SafeHtml {
  return html`<article class="rf-row">
  <div class="rf-head"><a class="eref" href="/kelulusan/${request.id}">${request.ref_no}</a>${stamp(statuses.get(request.status))}
    <span class="rf-who"><strong>${request.applicant_name}</strong><span class="muted small">${request.department_name}</span></span>
    <span class="mono small muted">${isoDate(request.created_at)}</span>
    ${linkButton(`/kelulusan/${request.id}`, t("pelulus.filed.open"), { size: "sm", variant: "ghost" })}</div>
  ${tracker(steps, statuses.get(request.status), { mini: true })}
</article>`;
}

export interface QueueView { t: Translate; pending: Paged<RequestRow>; statuses: Map<string, StatusRow> }

export interface DecidedView { t: Translate; decided: Paged<RequestRow>; statuses: Map<string, StatusRow>; steps: WorkflowStepRow[] }

export function kelulusanPage(view: QueueView): SafeHtml {
  const { t, statuses } = view;
  const count = html`<div class="pcount">${icon("clock", "lg")}<span class="k">${t("pelulus.pending")}</span><span class="v">${view.pending.total}</span></div>`;
  const open = (request: RequestRow) => linkButton(`/kelulusan/${request.id}`, t("pelulus.open"), { variant: "primary", size: "sm" });
  return html`${pageHead({ title: t("pelulus.title"), action: count })}
${requestLedger({ t, prefix: "pelulus", requests: view.pending.rows, statuses, actions: open })}
${pager(t, view.pending, pageLinks("/kelulusan", {}, "p"))}`;
}

export function selesaiPage(view: DecidedView): SafeHtml {
  const { t, statuses } = view;
  return html`${pageHead({ title: t("pelulus.filed.title", { n: view.decided.total }) })}
${view.decided.rows.map((request) => filed(t, request, statuses, view.steps))}
${pager(t, view.decided, pageLinks("/kelulusan/selesai", {}, "p"))}`;
}

export interface DecideView { t: Translate; entry: Case; statuses: Map<string, StatusRow>; actions: TransitionRow[]; note: string; error: string }

export function decidePage(view: DecideView): SafeHtml {
  const { t, entry } = view;
  const { request } = entry;
  const body = html`${formError(view.error)}${requestHead(t, request, view.statuses.get(request.status))}
<div class="ih"><h4 class="micro">${t("stor.detail.items")}</h4></div>
${itemsTable(t, entry.items, compareColumns(t, entry.items))}
${history(t, entry.events, view.statuses)}`;
  const base = `/kelulusan/${request.id}`;
  const foot = actionFoot({ t, base, transitions: view.actions, note: view.note, layout: "sigrow", label: t("pelulus.detail.note"), placeholder: t("pelulus.detail.note.ph") });
  return detailModal({ t, request, base, actions: view.actions, back: "/kelulusan", body, foot });
}
