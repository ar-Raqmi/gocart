import type { Translate } from "../../core/copy";
import { type Paged, pageLinks } from "../../core/paging";
import type { CategoryRow, StockItemRow } from "../../core/types";
import { note, pageHead, pager, plate } from "../../ui/components";
import { button, input, qtyStepper, select } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";

export interface KatalogFilter { q: string; categoryId: number | null; page: number }

/** href builder of the catalogue for a filter; the page is the only thing the pager changes. */
export function katalogLinks(filter: KatalogFilter): (page: number) => string {
  return pageLinks("/katalog", { q: filter.q, kategori: filter.categoryId ?? undefined });
}
export interface KatalogData {
  items: Paged<StockItemRow>; categories: CategoryRow[]; cart: Map<number, number>; filter: KatalogFilter;
}


/** Colour and specification of a plate on one muted line; never balance or price. */
function details(item: StockItemRow): SafeHtml | "" {
  const parts = [item.colour, item.spec].filter(Boolean).join(" · ");
  return parts ? html`<p class="small muted">${parts}</p>` : "";
}

function addForm(t: Translate, item: StockItemRow, data: KatalogData): SafeHtml {
  const inCart = data.cart.get(item.id);
  return html`<form class="kat-add" id="item-${item.id}" method="post" action="/troli/tambah" data-cart-add data-done-label="${t("pemohon.katalog.added")}">
  <input type="hidden" name="item" value="${item.id}"><input type="hidden" name="q" value="${data.filter.q}"><input type="hidden" name="kategori" value="${data.filter.categoryId ?? ""}"><input type="hidden" name="page" value="${data.filter.page}">
  ${qtyStepper(t, { value: inCart ?? 1, label: t("pemohon.katalog.qty_of", { item: item.name }) })}${button(t("pemohon.katalog.add"), { size: "sm", variant: inCart ? "primary" : "" })}
</form>`;
}

function filterBar(t: Translate, data: KatalogData): SafeHtml {
  const categories = [{ value: "", label: t("pemohon.katalog.all_categories") }, ...data.categories.map((row) => ({ value: row.id, label: row.name }))];
  return html`<form class="row kat-filter" method="get" action="/katalog">
  ${input({ name: "q", value: data.filter.q, icon: "search", placeholder: t("pemohon.katalog.search_placeholder") })}
  ${select("kategori", categories, data.filter.categoryId ?? "", true)}
  ${button(t("pemohon.katalog.search"), { icon: "search" })}
</form>`;
}

export function katalogPage(t: Translate, data: KatalogData): SafeHtml {
  const grid = data.items.rows.length
    ? html`<div class="specgrid kat-grid">${data.items.rows.map((item) => plate(item, { inCart: data.cart.has(item.id), details: details(item), action: addForm(t, item, data) }))}</div>`
    : note("search", t("pemohon.katalog.empty.title"), t("pemohon.katalog.empty.text"), "brass");
  return html`${pageHead({ title: t("pemohon.katalog.title"), titleHidden: true })}
${filterBar(t, data)}
${grid}
${pager(t, data.items, katalogLinks(data.filter))}`;
}
