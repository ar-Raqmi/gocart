import type { Translate } from "../../core/copy";
import { type Paged, pageLinks } from "../../core/paging";
import type { RequestRow, StatusRow } from "../../core/types";
import { ledger, pageHead, pager, stamp } from "../../ui/components";
import { input, linkButton, select } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";
import { isoDate } from "./shared";

export interface PermohonanListData { rows: Paged<RequestRow>; statuses: StatusRow[]; q: string; status: string }


function rowCells(t: Translate, row: RequestRow, status: StatusRow | undefined): (SafeHtml | string)[] {
  return [
    html`<span class="ref">${row.ref_no}</span>`,
    html`<span class="mono">${isoDate(row.created_at)}</span>`,
    html`<span class="mono">${row.item_count ?? 0}</span> <span class="small muted">${t("pemohon.list.items_unit")}</span>`,
    html`<span class="marg">${row.purpose}</span>`,
    stamp(status),
    html`<div class="acts">${linkButton(`/permohonan/${row.id}`, t("pemohon.list.open"), { size: "sm", icon: "eye" })}${linkButton(`/dokumen/kewps8/${row.id}`, t("pemohon.list.kewps8"), { size: "sm", variant: "ghost", icon: "printer" })}</div>`,
  ];
}

export function permohonanListPage(t: Translate, data: PermohonanListData): SafeHtml {
  const statuses = [{ value: "", label: t("pemohon.list.all_statuses") }, ...data.statuses.map((row) => ({ value: row.code, label: row.label }))];
  const byCode = new Map(data.statuses.map((status) => [status.code, status]));
  const columns = ["ref", "date", "count", "purpose", "status", "actions"].map((key) => ({ label: t(`pemohon.list.col.${key}`), num: key === "count" || key === "actions" }));
  const rows = data.rows.rows.map((row) => rowCells(t, row, byCode.get(row.status)));
  return html`${pageHead({ title: t("pemohon.list.title"), action: linkButton("/katalog", t("pemohon.list.new"), { variant: "primary", icon: "plus" }) })}
<form class="row pm-search" method="get" action="/permohonan">
  ${input({ name: "q", value: data.q, icon: "search", placeholder: t("pemohon.list.search_placeholder") })}
  ${select("status", statuses, data.status, true)}
  <button class="btn btn-sm" type="submit">${icon("search")}<span>${t("pemohon.list.search")}</span></button>
</form>
<div class="pm-list">${ledger(columns, rows, { empty: t("pemohon.list.empty") })}</div>
${pager(t, data.rows, pageLinks("/permohonan", { q: data.q, status: data.status }))}`;
}
