import type { Translate } from "../../core/copy";
import { slicePage, pageLinks } from "../../core/paging";
import type { CategoryRow, StockItemRow } from "../../core/types";
import { ledger, pageHead, pager, tableScroll, thumb } from "../../ui/components";
import { button, field, input, linkButton, modalPage, qtyInput, select } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";
import { type StockLevel, money, percent, stockLevel } from "./format";
import { formError } from "./parts";

// /stor/inventori (design 10) and /stor/inventori/baru (design 11).

/** Segment colours of the stock-value strip, cycled (theme token names). */
const STRIP_TOKENS = ["dakwat", "buku", "tembaga", "meterai", "ink", "dakwat-deep"];
const STRIP_LABEL_MIN_SHARE = 12;

function gauge(t: Translate, level: StockLevel): SafeHtml {
  return html`<span class="gauge ${level}"><i></i><i></i><i></i></span><span>${t(`stor.level.${level}`)}</span>`;
}

function value(item: StockItemRow): number {
  return (item.unit_price_sen ?? 0) * item.balance;
}

function valuePanel(t: Translate, items: StockItemRow[], total: number): SafeHtml {
  const segments = items.filter((item) => value(item) > 0).map((item, index) => {
    const share = percent(value(item), total);
    return html`<span style="flex:${value(item)};background:var(--${STRIP_TOKENS[index % STRIP_TOKENS.length]})" title="${item.code}">${share >= STRIP_LABEL_MIN_SHARE ? item.code : ""}</span>`;
  });
  return html`<section class="ip ip-b"><div class="ip-h">${icon("chart")}<span>${t("stor.inv.value.title")}</span></div>
<span class="micro">${t("stor.inv.value.label")}</span><div class="tot">${money(t, total)}</div><div class="valstrip">${segments}</div></section>`;
}

function balanceForm(t: Translate, item: StockItemRow): SafeHtml {
  return html`<form class="baki-form" method="post" action="/stor/inventori/${item.id}/baki">${qtyInput("balance", item.balance)}${button(t("stor.inv.update"), { variant: "ghost", size: "xs", icon: "edit" })}</form>`;
}

function stockTable(t: Translate, items: StockItemRow[]): SafeHtml {
  const columns = ["code", "name", "unit", "balance", "level", "action"].map((key) => ({ label: t(`stor.inv.col.${key}`), num: key === "balance" }));
  const rows = items.map((item) => {
    const level = stockLevel(item);
    return [
      html`<span class="ref">${item.code}</span>`, html`<span class="thumbed">${thumb(item)}<strong>${item.name}</strong></span>`, html`<span class="muted">${item.unit}</span>`,
      html`<span class="bigbal">${item.balance}</span>`,
      html`<span class="lv ${level}">${gauge(t, level)}</span>`, balanceForm(t, item),
    ];
  });
  return ledger(columns, rows, { className: "inv-a" });
}

function priceTable(t: Translate, items: StockItemRow[], total: number): SafeHtml {
  const body = items.map((item) => html`<tr><td class="ref">${item.code}</td><td><span class="thumbed">${thumb(item)}<strong>${item.name}</strong></span></td><td class="muted">${item.category_name}</td><td class="muted">${item.unit}</td>
<td class="num mono">${item.unit_price_sen === null ? "-" : money(t, item.unit_price_sen)}</td><td class="num"><span class="pill-bal ${stockLevel(item)}">${item.balance}</span></td>
<td class="num"><span class="mono">${money(t, value(item))}</span></td></tr>`);
  const head = ["code", "name", "category", "unit", "price", "balance", "value"].map((key) => html`<th class="${["price", "balance", "value"].includes(key) ? "num" : ""}">${t(`stor.inv.price.col.${key}`)}</th>`);
  return html`<section class="sec-b"><div class="subtabs"><span class="subtab is-active">${icon("chart")}${t("stor.inv.value.title")}</span></div>
${tableScroll(html`<table class="ledger inv-b"><thead><tr>${head}</tr></thead><tbody>${body}</tbody><tfoot><tr><td colspan="6"></td><td class="num">${money(t, total)}</td></tr></tfoot></table>`)}</section>`;
}

export interface InventoryView { t: Translate; items: StockItemRow[]; page: number }

export function inventoryPage(view: InventoryView): SafeHtml {
  const { t, items } = view;
  const total = items.reduce((sum, item) => sum + value(item), 0);
  const add = linkButton("/stor/inventori/baru", t("stor.inv.add"), { variant: "buku", icon: "plus" });
  const shown = slicePage(items, view.page);
  return html`${pageHead({ title: t("stor.inv.title"), action: add })}
<div class="instr">${valuePanel(t, items, total)}</div>
${stockTable(t, shown.rows)}
${pager(t, shown, pageLinks("/stor/inventori", {}))}
${priceTable(t, shown.rows, total)}`;
}

export interface NewStockForm { code: string; name: string; category_id: string; unit: string; balance: string; error: string }
export interface NewStockView { t: Translate; categories: CategoryRow[]; form: NewStockForm; suggestedCode: string }

function newStockFields(view: NewStockView): SafeHtml {
  const { t, form } = view;
  const categories = view.categories.map((row) => ({ value: row.id, label: row.name }));
  return html`<div class="newstock">${formError(form.error)}
${field(t("stor.new.code"), input({ name: "code", value: form.code, placeholder: t("stor.new.code.ph", { code: view.suggestedCode }), required: true }), { required: true })}
${field(t("stor.new.name"), input({ name: "name", value: form.name, placeholder: t("stor.new.name.ph"), required: true }), { required: true })}
${field(t("stor.new.category"), select("category_id", categories, form.category_id))}
<div class="pair">${field(t("stor.new.unit"), input({ name: "unit", value: form.unit, placeholder: t("stor.new.unit.ph"), required: true }), { required: true })}
${field(t("stor.new.balance"), input({ name: "balance", type: "number", value: form.balance, min: 0, required: true }), { required: true })}</div>
${field(t("stor.new.photo"), html`<input class="input" type="file" name="photo" accept="image/png,image/jpeg,image/webp">`)}</div>`;
}

export function newStockPage(view: NewStockView): SafeHtml {
  const { t } = view;
  const foot = html`<span class="push"></span>${linkButton("/stor/inventori", t("stor.new.cancel"), { variant: "ghost" })}${button(t("stor.new.save"), { variant: "buku", icon: "check" })}`;
  const modal = modalPage({ title: t("stor.new.title"), body: newStockFields(view), foot, closeHref: "/stor/inventori", closeLabel: t("stor.detail.close"), width: 560 });
  return html`<form method="post" action="/stor/inventori/baru" enctype="multipart/form-data">${modal}</form>`;
}
