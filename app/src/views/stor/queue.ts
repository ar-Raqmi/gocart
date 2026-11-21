import type { Translate } from "../../core/copy";
import { type Paged, pageLinks } from "../../core/paging";
import type { RequestItemRow, RequestRow, StatusRow } from "../../core/types";
import { ledger, pageHead, pager, thumb } from "../../ui/components";
import { linkButton } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";
import { requestLedger } from "./parts";

// /stor (designs 07 + 08) and /stor/serahan (09): Ambil -> Serah -> Selesai.

export interface StorHome { t: Translate; queue: Paged<RequestRow>; statuses: Map<string, StatusRow> }

export function storHomePage(view: StorHome): SafeHtml {
  const { t } = view;
  const review = (request: RequestRow) => linkButton(`/stor/permohonan/${request.id}`, t("stor.queue.open"), { variant: "primary", size: "sm" });
  return html`${pageHead({ title: t("stor.title") })}
${requestLedger({ t, prefix: "stor.queue", requests: view.queue.rows, statuses: view.statuses, actions: review })}
${pager(t, view.queue, pageLinks("/stor", {}))}`;
}

/** The three stages of a handover: pull the stock off the shelf, give it to the applicant, done. */
export const SERAHAN_TABS = ["ambil", "serah", "selesai"] as const;
export type SerahanTab = (typeof SERAHAN_TABS)[number];

export interface SerahanView {
  t: Translate; tab: SerahanTab; requests: Paged<RequestRow>; items: Map<number, RequestItemRow[]>; counts: Record<SerahanTab, number>;
}

function serahanTabs(t: Translate, view: SerahanView): SafeHtml {
  const glyph: Record<SerahanTab, string> = { ambil: "boxes", serah: "truck", selesai: "check" };
  return html`<nav class="subtabs">${SERAHAN_TABS.map((tab) =>
    html`<a class="subtab ${tab === view.tab ? "is-active" : ""}" href="/stor/serahan?tab=${tab}">${icon(glyph[tab])}<span>${t(`stor.serahan.tab.${tab}`)} <span class="pc">${view.counts[tab]}</span></span></a>`)}</nav>`;
}

function itemThumbs(items: RequestItemRow[], tab: SerahanTab): SafeHtml {
  const qty = (item: RequestItemRow) => (tab === "ambil" ? item.qty_approved : item.qty_issued ?? item.qty_approved);
  return html`<div class="thumbs">${items.map((item) => thumb(item, qty(item)))}</div>`;
}

function serahanAction(t: Translate, tab: SerahanTab, request: RequestRow): SafeHtml {
  if (tab === "ambil") return linkButton(`/stor/permohonan/${request.id}`, t("stor.serahan.do.ambil"), { variant: "primary", size: "sm" });
  if (tab === "serah") return linkButton(`/stor/serahan/imbas?token=${encodeURIComponent(request.qr_token ?? "")}`, t("stor.serahan.do.serah"), { variant: "primary", size: "sm", icon: "qr" });
  return linkButton(`/dokumen/kewps8/${request.id}`, t("stor.detail.kewps8"), { variant: "ghost", size: "sm", icon: "printer" });
}

export function serahanPage(view: SerahanView): SafeHtml {
  const { t, tab } = view;
  const columns = ["ref", "applicant", "items", "date", "action"].map((key) => ({ label: key === "action" ? "" : t(`stor.serahan.col.${key}`) }));
  const rows = view.requests.rows.map((request) => [
    html`<span class="ref">${request.ref_no}</span>`,
    html`<strong>${request.applicant_name}</strong><div class="small muted">${request.department_name}</div><span class="ref narrow-only">${request.ref_no}</span>`,
    itemThumbs(view.items.get(request.id) ?? [], tab),
    html`<span class="mono">${request.created_at.slice(0, 10)}</span>`,
    html`<div class="acts">${serahanAction(t, tab, request)}</div>`,
  ]);
  const scan = tab === "serah" ? linkButton("/stor/serahan/imbas", t("stor.serahan.scan"), { icon: "qr" }) : "";
  return html`${pageHead({ title: t("stor.serahan.title"), action: scan })}
${serahanTabs(t, view)}
<div class="rq-ledger rq-serahan">${ledger(columns, rows, { empty: t(`stor.serahan.empty.${tab}`) })}</div>
${pager(t, view.requests, pageLinks("/stor/serahan", { tab }))}`;
}
