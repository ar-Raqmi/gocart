import { type Paged, pageLinks } from "../../core/paging";
import type { StatusRow } from "../../core/types";
import { note, pager, stamp, tableScroll } from "../../ui/components";
import { button, field, linkButton, modalPage, postButton } from "../../ui/forms";
import { type HtmlValue, type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";
import { type Errors, type OptionMap, type Row, display, formField } from "./fields";
import { type AdminView, adminTop, searchBar, withQuery } from "./frame";
import type { FieldDef, TableDef } from "./schema";

// Generic table editor pages: list (search + sort), create/edit form, remove confirmation. Driven by schema.ts.

export interface ListModel { def: TableDef; pk: string; rows: Paged<Row>; options: OptionMap; query: Record<string, string | undefined>; total: number }
export interface FormModel { def: TableDef; id: string | null; row: Row; errors: Errors; options: OptionMap; passwordError?: string }

function base(def: TableDef): string {
  return `/admin/data/${def.slug}`;
}

function preview(def: TableDef, row: Row): HtmlValue {
  return def.preview === "stamp" ? stamp(row as unknown as StatusRow) : "";
}

function sortHeader(view: AdminView, def: FieldDef, query: ListModel["query"]): SafeHtml {
  const current = query.sort === def.name;
  const dir = current && query.dir !== "desc" ? "desc" : "asc";
  const mark = current ? (query.dir === "desc" ? "▼" : "▲") : "";
  return html`<th class="${["int", "decimal", "money"].includes(def.kind) ? "num" : ""}"><a class="ad-sort" href="${withQuery(query, { sort: def.name, dir })}">${view.t(def.label)} ${mark}</a></th>`;
}

function removeLabel(def: TableDef, row: Row): string {
  if (def.remove === "deactivate") return Number(row.active) ? "admin.btn.deactivate" : "admin.btn.activate";
  return "admin.btn.delete";
}

function rowActions(view: AdminView, model: ListModel, row: Row): SafeHtml {
  const href = `${base(model.def)}/${encodeURIComponent(String(row[model.pk]))}`;
  const remove = model.def.remove === "none" ? "" : linkButton(`${href}/padam`, view.t(removeLabel(model.def, row)), { size: "xs", variant: "quiet" });
  return html`<div class="acts">${linkButton(href, view.t("admin.btn.edit"), { size: "xs", icon: "edit" })}${remove}</div>`;
}

function listRow(view: AdminView, model: ListModel, fields: FieldDef[], row: Row): SafeHtml {
  const off = "active" in row && !Number(row.active);
  const cells = fields.map((def) => html`<td class="${["int", "decimal", "money"].includes(def.kind) ? "num" : ""}">${display(def, row, model.options, view.t)}</td>`);
  return html`<tr class="${off ? "ad-off" : ""}">${model.def.preview ? html`<td>${preview(model.def, row)}</td>` : ""}${cells}<td>${rowActions(view, model, row)}</td></tr>`;
}

function listSearch(view: AdminView, model: ListModel): SafeHtml {
  const { t } = view;
  const keepSort = model.query.sort ? html`<input type="hidden" name="sort" value="${model.query.sort}"><input type="hidden" name="dir" value="${model.query.dir ?? ""}">` : "";
  return searchBar(view, { q: model.query.q ?? "", placeholder: t("admin.search.placeholder"), extra: keepSort, count: t("admin.search.count", { shown: model.rows.total, total: model.total }) });
}

export function listPage(view: AdminView, model: ListModel): SafeHtml {
  const { t } = view;
  const { def } = model;
  const fields = def.fields.filter((field) => field.list);
  const action = def.create ? linkButton(`${base(def)}/baru`, t("admin.btn.new"), { variant: "primary", icon: "plus" }) : "";
  const head = html`<tr>${def.preview ? html`<th>${t("admin.col.preview")}</th>` : ""}${fields.map((field) => sortHeader(view, field, model.query))}<th></th></tr>`;
  const body = model.rows.rows.length ? model.rows.rows.map((row) => listRow(view, model, fields, row))
    : html`<tr><td class="muted" colspan="${fields.length + 2}">${t("admin.empty")}</td></tr>`;
  return html`${adminTop(view, { title: t(def.title), action })}${listSearch(view, model)}
${tableScroll(html`<table class="ledger compact ad-list"><thead>${head}</thead><tbody>${body}</tbody></table>`)}
${pager(view.t, model.rows, pageLinks(base(def), model.query))}`;
}

function passwordPanel(view: AdminView, model: FormModel): SafeHtml {
  const { t } = view;
  if (model.def.table !== "users" || model.id === null) return html``;
  const error = model.passwordError ? t(model.passwordError) : undefined;
  return html`<section class="ad-panel"><h2 class="h3">${icon("key")} ${t("admin.pw.title")}</h2><p class="small muted">${t("admin.pw.lede")}</p>
<form class="ad-grid" method="post" action="${base(model.def)}/${model.id}/kata-laluan">
  ${field(t("admin.pw.new"), html`<input class="input" type="password" name="password" autocomplete="new-password" minlength="8" required>`, { required: true, error })}
  ${field(t("admin.pw.confirm"), html`<input class="input" type="password" name="confirm" autocomplete="new-password" minlength="8" required>`, { required: true })}
  <div class="ad-actions">${button(t("admin.pw.save"), { icon: "lock" })}</div>
</form></section>`;
}

export function formPage(view: AdminView, model: FormModel): SafeHtml {
  const { t } = view;
  const { def, row, errors } = model;
  const editing = model.id !== null;
  const name = String(row[def.display] ?? "");
  const title = editing ? t("admin.form.edit", { table: t(def.title), name }) : t("admin.form.new", { table: t(def.title) });
  const multipart = def.fields.some((field) => field.kind === "image");
  const fields = def.fields.map((field) => formField(field, row[field.name] ?? null, model.options, t, errors[field.name], editing && field.createOnly));
  const failed = Object.keys(errors).length ? note("alert", t("admin.form.invalid"), t("admin.form.invalid.text"), "red") : "";
  return html`${adminTop(view, { title, action: preview(def, row) })}${failed}
<form class="ad-grid" method="post"${multipart ? html` enctype="multipart/form-data"` : ""}>
  ${fields}
  <div class="ad-actions">${button(t("admin.btn.save"), { variant: "primary", icon: "check" })}${linkButton(base(def), t("admin.btn.cancel"), { variant: "ghost" })}</div>
</form>${passwordPanel(view, model)}`;
}

export function confirmPage(view: AdminView, def: TableDef, id: string, row: Row): SafeHtml {
  const { t } = view;
  const kind = removeLabel(def, row).replace("admin.btn.", "");
  const name = String(row[def.display] ?? id);
  const back = base(def);
  return html`${adminTop(view, { title: t(def.title) })}${modalPage({
    title: t(`admin.confirm.${kind}.title`, { name }), closeHref: back, closeLabel: t("admin.btn.cancel"), width: 640,
    body: html`<p>${t(`admin.confirm.${kind}.text`, { name })}</p>`,
    foot: html`${linkButton(back, t("admin.btn.cancel"), { variant: "ghost" })}${postButton(`${back}/${encodeURIComponent(id)}/padam`, t(`admin.btn.${kind}`), { variant: kind === "activate" ? "buku" : "seal-solid" })}`,
  })}`;
}
