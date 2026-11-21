import type { Translate } from "../../core/copy";
import type { RequestEventRow, RequestItemRow, RequestRow, StatusRow, TransitionRow } from "../../core/types";
import { qtyInput } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { type ItemColumn, actionFoot, detailModal, formError, history, itemsTable, qty, requestHead } from "./parts";

/** review = adjust recommended quantities; issue = fill issued quantities; view = read-only. */
export type StorMode = "review" | "issue" | "view";

export interface StorForm { note: string; quantities: Record<number, string>; error: string }
export interface StorRequestView {
  t: Translate; request: RequestRow; items: RequestItemRow[]; events: RequestEventRow[]; statuses: Map<string, StatusRow>;
  actions: TransitionRow[]; mode: StorMode; back: string; form: StorForm;
}

export const BLANK_FORM: StorForm = { note: "", quantities: {}, error: "" };

/** The balance beside whether it covers what was asked: a fact about this request, not a bar scaled to other stock. */
function balanceCell(t: Translate, item: RequestItemRow): SafeHtml {
  const enough = item.balance >= item.qty_requested;
  return html`<span class="baki"><span class="mono">${item.balance}</span><span class="cover ${enough ? "ok" : "short"}">${t(enough ? "stor.detail.enough" : "stor.detail.short")}</span></span>`;
}

function editBox(view: StorRequestView, item: RequestItemRow, value: number, max: number): SafeHtml {
  const typed = view.form.quantities[item.id];
  return html`${qtyInput(`qty_${item.id}`, typed === undefined ? value : Number(typed), { max, edit: true })}`;
}

function columns(view: StorRequestView): ItemColumn[] {
  const { t, mode } = view;
  const recommended: ItemColumn["cell"] = mode === "review"
    ? (item) => editBox(view, item, item.qty_recommended ?? item.qty_requested, item.qty_requested)
    : (item) => qty(item.qty_recommended, "syr");
  const issued: ItemColumn["cell"] = mode === "issue"
    ? (item) => editBox(view, item, item.qty_issued ?? item.qty_approved ?? 0, item.qty_approved ?? 0)
    : (item) => qty(item.qty_issued);
  const requested = { label: t("stor.detail.col.requested"), num: true, cell: (item: RequestItemRow) => qty(item.qty_requested) };
  const approved = { label: t("stor.detail.col.approved"), num: true, cell: (item: RequestItemRow) => qty(item.qty_approved, "lul") };
  const balance = { label: t("stor.detail.col.balance"), num: true, cell: (item: RequestItemRow) => balanceCell(t, item) };
  if (mode === "review") return [requested, balance, { label: t("stor.detail.col.recommended"), num: true, cell: recommended }];
  if (mode === "issue") return [approved, { label: t("stor.detail.col.issued"), num: true, cell: issued }];
  return [requested, approved, { label: t("stor.detail.col.issued"), num: true, cell: issued }];
}

function qrBox(t: Translate, request: RequestRow): SafeHtml {
  if (!request.qr_token) return html``;
  return html`<div class="qrbox"><img src="/qr/${request.id}.svg" alt="${request.qr_token}"><div><span class="micro">${t("stor.detail.qr")}</span><p><span class="tok">${request.qr_token}</span></p></div></div>`;
}

function body(view: StorRequestView): SafeHtml {
  const { t, request } = view;
  return html`${formError(view.form.error)}${requestHead(t, request, view.statuses.get(request.status))}
<div class="ih"><h4 class="micro">${t("stor.detail.items")}</h4></div>
${itemsTable(t, view.items, columns(view))}
${qrBox(t, request)}
${history(t, view.events, view.statuses)}`;
}

/** /stor/permohonan/:id — design 07 modal as its own page. */
export function storRequestPage(view: StorRequestView): SafeHtml {
  const { t, request, mode } = view;
  const base = `/stor/permohonan/${request.id}`;
  const foot = actionFoot({
    t, base, transitions: view.actions, note: view.form.note, layout: "notes-foot",
    label: t(`stor.detail.note.${mode}`), placeholder: t(`stor.detail.note.${mode}.ph`),
  });
  return detailModal({ t, request, base, actions: view.actions, back: view.back, body: body(view), foot });
}
