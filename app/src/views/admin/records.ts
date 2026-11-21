import type { AuditRow, RequestEventRow, RequestItemRow, RequestRow, StatusRow, WorkflowStepRow } from "../../core/types";
import { type Paged, pageLinks } from "../../core/paging";
import { ledger, pager, stamp, tracker } from "../../ui/components";
import { type SelectOption, linkButton, select } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { auditLog } from "./dashboard";
import { type AdminView, adminTop, searchBar } from "./frame";

// Requests overview (all requests, filter by status / department), one request read-only, and the full audit log.

export interface RequestsModel { rows: Paged<RequestRow>; statuses: StatusRow[]; departments: SelectOption[]; status: string; department: string; q: string }

function when(at: string): string {
  return at.slice(0, 16).replace("T", " ");
}

function filterBar(view: AdminView, model: RequestsModel): SafeHtml {
  const { t } = view;
  const statuses = [{ value: "", label: t("admin.req.all_status") }, ...model.statuses.map((row) => ({ value: row.code, label: row.label }))];
  const departments = [{ value: "", label: t("admin.req.all_dept") }, ...model.departments];
  return searchBar(view, { q: model.q, placeholder: t("admin.req.placeholder"), count: t("admin.req.count", { n: model.rows.total }),
    extra: html`${select("status", statuses, model.status)}${select("department", departments, model.department)}` });
}

export function requestsPage(view: AdminView, model: RequestsModel): SafeHtml {
  const { t } = view;
  const byCode = new Map(model.statuses.map((row) => [row.code, row]));
  const rows = model.rows.rows.map((row) => [
    html`<a class="ref" href="/admin/permohonan/${row.id}">${row.ref_no}</a>`, html`<span class="ad-nowrap">${when(row.created_at).slice(0, 10)}</span>`,
    html`${row.applicant_name}<div class="small muted">${row.department_name}</div>`, row.purpose, stamp(byCode.get(row.status)),
    html`<div class="acts">${linkButton(`/admin/permohonan/${row.id}`, t("admin.req.open"), { size: "xs", icon: "eye" })}${linkButton(`/dokumen/kewps8/${row.id}`, t("admin.req.kewps8"), { size: "xs", icon: "printer" })}</div>`,
  ]);
  const columns = ["admin.req.ref", "admin.req.date", "admin.req.applicant", "admin.req.purpose", "admin.req.status", ""].map((key) => ({ label: key ? t(key) : "" }));
  return html`${adminTop(view, { title: t("admin.req.title") })}${filterBar(view, model)}<div class="ad-req">${ledger(columns, rows, { compact: true, empty: t("admin.empty") })}</div>
${pager(t, model.rows, pageLinks("/admin/permohonan", { q: model.q, status: model.status, department: model.department }))}`;
}

export interface RequestModel { request: RequestRow; items: RequestItemRow[]; events: RequestEventRow[]; steps: WorkflowStepRow[]; status: StatusRow | undefined; statuses: StatusRow[] }

function qty(value: number | null): string {
  return value === null ? "—" : String(value);
}

export function requestPage(view: AdminView, model: RequestModel): SafeHtml {
  const { t } = view;
  const { request } = model;
  const labels = new Map(model.statuses.map((row) => [row.code, row.label]));
  const items = ledger(["admin.req.item", "admin.req.q_req", "admin.req.q_rec", "admin.req.q_app", "admin.req.q_iss", "admin.req.q_rcv"].map((key, i) => ({ label: t(key), num: i > 0 })),
    model.items.map((item) => [html`<span class="ref">${item.code}</span> ${item.name}`, item.qty_requested, qty(item.qty_recommended), qty(item.qty_approved), qty(item.qty_issued), qty(item.qty_received)]), { compact: true });
  const events = ledger(["admin.req.date", "admin.req.event", "admin.req.actor", "admin.req.note"].map((key) => ({ label: t(key) })),
    model.events.map((event) => [when(event.at), html`<span class="mono small">${event.action}</span> → ${labels.get(event.to_status) ?? event.to_status}`, event.actor_name ?? "—", event.note]), { compact: true, empty: t("admin.empty") });
  const action = html`<div class="row">${stamp(model.status, "lg")}${linkButton(`/dokumen/kewps8/${request.id}`, t("admin.req.kewps8"), { icon: "printer" })}</div>`;
  return html`${adminTop(view, { title: request.ref_no, action })}
<dl class="kv ad-kv"><dt>${t("admin.req.applicant")}</dt><dd>${request.applicant_name} · ${request.applicant_title}</dd><dt>${t("admin.req.dept")}</dt><dd>${request.department_name}</dd><dt>${t("admin.req.date")}</dt><dd>${when(request.created_at)}</dd><dt>${t("admin.req.purpose")}</dt><dd>${request.purpose}</dd></dl>
${tracker(model.steps, model.status)}<h2 class="h3 ad-h">${t("admin.req.items")}</h2>${items}<h2 class="h3 ad-h">${t("admin.req.events")}</h2>${events}
<p class="page-actions">${linkButton("/admin/permohonan", t("admin.req.back"), { variant: "ghost", icon: "arrow" })}</p>`;
}

export interface AuditModel { rows: Paged<AuditRow>; q: string; actor: string; actors: SelectOption[]; from: string; to: string }

export function auditPage(view: AdminView, model: AuditModel): SafeHtml {
  const { t } = view;
  const actors = [{ value: "", label: t("admin.audit.all_actors") }, ...model.actors];
  return html`${adminTop(view, { title: t("admin.audit.title") })}
${searchBar(view, { q: model.q, placeholder: t("admin.audit.placeholder"), count: t("admin.req.count", { n: model.rows.total }), extra: html`${select("actor", actors, model.actor)}
<input class="input ad-date" type="date" name="from" value="${model.from}" title="${t("admin.audit.from")}"><input class="input ad-date" type="date" name="to" value="${model.to}" title="${t("admin.audit.to")}">` })}
<section class="audit ad-audit">${model.rows.rows.length ? auditLog(model.rows.rows) : html`<p class="muted">${t("admin.empty")}</p>`}</section>
${pager(t, model.rows, pageLinks("/admin/audit", { q: model.q, actor: model.actor, from: model.from, to: model.to }))}`;
}
