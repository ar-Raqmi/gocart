import type { SettingRow, StatusRow, ThemeTokenRow, UiTextRow } from "../../core/types";
import { stamp, tableScroll } from "../../ui/components";
import { button, field, linkButton, select, textarea } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { type Errors, colorInput, imageInput, toggle } from "./fields";
import { type AdminView, adminTop, searchBar } from "./frame";

// Settings (typed by settings.type), UI text (search + inline edit) and theme tokens (colour pickers + live preview).

function groups<T extends { grp: string }>(rows: T[]): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const row of rows) map.set(row.grp, [...(map.get(row.grp) ?? []), row]);
  return [...map];
}

function errorOf(view: AdminView, errors: Errors, name: string): string | undefined {
  return errors[name] ? view.t(errors[name]) : undefined;
}

export interface SettingsModel { rows: SettingRow[]; values: Record<string, string>; errors: Errors; previews: Record<string, string> }

function settingControl(view: AdminView, row: SettingRow, value: string, preview?: string): SafeHtml {
  const name = row.key;
  switch (row.type) {
    case "longtext": return textarea(name, value);
    case "number": return html`<input class="input" type="number" step="any" min="0" name="${name}" value="${value}">`;
    case "bool": return toggle(name, value === "true", view.t("admin.on"));
    case "color": return colorInput(name, value);
    case "image": return imageInput(name, value, view.t);
    case "format": return html`<input class="input mono" type="text" name="${name}" value="${value}" data-format="${name}" autocomplete="off">
<span class="ad-format"><span class="micro">${view.t("admin.settings.preview")}</span> <output class="mono" data-preview-of="${name}">${preview}</output></span>`;
    default: return html`<input class="input" type="text" name="${name}" value="${value}" autocomplete="off">`;
  }
}

export function settingsPage(view: AdminView, model: SettingsModel): SafeHtml {
  const { t } = view;
  const sections = groups([...model.rows].sort((a, b) => a.sort - b.sort)).map(([grp, rows]) => html`<fieldset class="ad-fs"><legend class="micro">${t(`admin.grp.${grp}`)}</legend><div class="ad-grid">
${rows.map((row) => field(t(row.label_key), settingControl(view, row, model.values[row.key] ?? row.value, model.previews[row.key]), { error: errorOf(view, model.errors, row.key) }))}</div></fieldset>`);
  return html`${adminTop(view, { title: t("admin.settings.title") })}
<form method="post" enctype="multipart/form-data" class="ad-form">${sections}
<div class="ad-actions">${button(t("admin.btn.save"), { variant: "primary", icon: "check" })}</div></form>`;
}

export interface TextsModel { rows: UiTextRow[]; total: number; shown: number; q: string; module: string; modules: string[] }

function textRow(view: AdminView, model: TextsModel, row: UiTextRow): SafeHtml {
  const { t } = view;
  return html`<tr id="k-${row.key}"><td><span class="ref">${row.key}</span><div class="small muted">${t("admin.texts.used", { module: row.module || "—" })}</div></td>
<td><form class="ad-inline" method="post"><input type="hidden" name="key" value="${row.key}"><input type="hidden" name="q" value="${model.q}"><input type="hidden" name="module" value="${model.module}">
${textarea("text", row.text)}${button(t("admin.btn.save"), { size: "xs" })}</form></td></tr>`;
}

export function textsPage(view: AdminView, model: TextsModel): SafeHtml {
  const { t } = view;
  const modules = [{ value: "", label: t("admin.texts.all") }, ...model.modules.map((module) => ({ value: module, label: module }))];
  const more = model.total > model.shown ? html`<p class="small muted">${t("admin.texts.more", { shown: model.shown, total: model.total })}</p>` : "";
  return html`${adminTop(view, { title: t("admin.texts.title") })}
${searchBar(view, { q: model.q, placeholder: t("admin.texts.placeholder"), extra: select("module", modules, model.module), count: t("admin.search.count", { shown: model.shown, total: model.total }) })}
${tableScroll(html`<table class="ledger compact ad-texts"><thead><tr><th>${t("admin.texts.key")}</th><th>${t("admin.texts.text")}</th></tr></thead>
<tbody>${model.rows.length ? model.rows.map((row) => textRow(view, model, row)) : html`<tr><td class="muted" colspan="2">${t("admin.empty")}</td></tr>`}</tbody></table>`)}${more}`;
}

export interface ThemeModel { tokens: ThemeTokenRow[]; resolved: Map<string, string>; values: Record<string, string>; errors: Errors; statuses: StatusRow[]; themeCss: string }

function previewStrip(view: AdminView, model: ThemeModel): SafeHtml {
  const { t } = view;
  return html`<section class="ad-preview" data-theme-preview><div class="micro">${t("admin.theme.preview")}</div>
<div class="row ad-wrap">${model.statuses.map((status) => stamp(status))}</div>
<div class="row ad-wrap">${button(t("admin.theme.sample.primary"), { variant: "primary", icon: "send" })}${button(t("admin.theme.sample.buku"), { variant: "buku", icon: "check" })}${button(t("admin.theme.sample.seal"), { variant: "seal", icon: "x" })}${button(t("admin.theme.sample.ghost"), { variant: "ghost" })}${linkButton("#", t("admin.theme.sample.quiet"), { variant: "quiet" })}</div>
<div class="ad-sample-sheet"><span class="micro">${t("admin.theme.sample.running")}</span><div class="h3">${t("admin.theme.sample.title")}</div><p class="small">${t("admin.theme.sample.text")}</p></div></section>`;
}

export function themePage(view: AdminView, model: ThemeModel): SafeHtml {
  const { t } = view;
  const sections = groups(model.tokens).map(([grp, tokens]) => html`<fieldset class="ad-fs"><legend class="micro">${t(`admin.tgrp.${grp}`)}</legend><div class="ad-grid ad-grid-3">
${tokens.map((token) => field(t(token.label_key), html`${colorInput(`tok:${token.name}`, model.values[token.name] ?? token.value, model.resolved.get(token.name) ?? "")}<span class="ad-hint mono">--${token.name}</span>`, { error: errorOf(view, model.errors, token.name) }))}</div></fieldset>`);
  return html`${adminTop(view, { title: t("admin.theme.title") })}${previewStrip(view, model)}
<form method="post" class="ad-form">${sections}
<div class="ad-actions">${button(t("admin.btn.save"), { variant: "primary", icon: "check" })}</div></form>`;
}
