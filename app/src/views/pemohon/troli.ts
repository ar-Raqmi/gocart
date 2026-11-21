import type { Translate } from "../../core/copy";
import type { CartLineRow } from "../../core/types";
import { note } from "../../ui/components";
import { field, linkButton, modalPage, qtyStepper, textarea } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";

export interface TroliData { lines: CartLineRow[]; purpose: string; purposeError?: string; error?: string }

const FORM_ID = "troli-hantar";

/**
 * One cart line. With JS the stepper saves itself (app.js, `data-cart-line`); without JS Enter or the tick button
 * submits the typed quantity. Remove is a plain submit button either way.
 */
function cartLine(t: Translate, line: CartLineRow): SafeHtml {
  const picture = line.image_key ? html`<img src="/media/${line.image_key}" alt="">` : icon("boxes", "lg");
  const update = t("pemohon.troli.update");
  return html`<div class="ci">
  <div class="ct">${picture}</div>
  <div><div class="plate-no">${line.code}</div><div class="cn">${line.name}</div><div class="small muted">${t("plate.unit")} ${line.unit}</div></div>
  <form class="ci-form" method="post" action="/troli/kemaskini" data-cart-line><input type="hidden" name="item" value="${line.stock_item_id}">
    <span class="ci-qty">${qtyStepper(t, { value: line.qty, label: t("pemohon.katalog.qty_of", { item: line.name }) })}<button class="ci-ok" type="submit" title="${update}" aria-label="${update}">${icon("check")}</button></span>
    <button class="btn btn-quiet btn-sm ci-del" type="submit" name="set" value="0" title="${t("pemohon.troli.remove")}" aria-label="${t("pemohon.troli.remove")}">${icon("trash")}</button>
  </form>
</div>`;
}

function troliBody(t: Translate, data: TroliData): SafeHtml {
  if (!data.lines.length) return note("cart", t("pemohon.troli.empty.title"), t("pemohon.troli.empty.text"), "brass");
  const purpose = field(t("pemohon.troli.purpose"), textarea("purpose", data.purpose, t("pemohon.troli.purpose_placeholder")), { required: true, error: data.purposeError });
  return html`${data.error ? note("alert", t("pemohon.troli.error.title"), data.error, "red") : ""}
<div>${data.lines.map((line) => cartLine(t, line))}</div>
<form id="${FORM_ID}" class="troli-purpose" method="post" action="/troli/hantar">${purpose}</form>`;
}

function troliFoot(t: Translate, data: TroliData): SafeHtml {
  if (!data.lines.length) return html`<span class="push"></span>${linkButton("/katalog", t("pemohon.troli.to_katalog"), { variant: "primary" })}`;
  return html`<span class="push"></span><button class="btn btn-primary" type="submit" form="${FORM_ID}">${icon("send")}<span>${t("pemohon.troli.submit")}</span></button>`;
}

/** Design 03 (the cart modal) as its own page. */
export function troliPage(t: Translate, data: TroliData): SafeHtml {
  return modalPage({
    title: t("pemohon.troli.title"), body: troliBody(t, data), foot: troliFoot(t, data),
    closeHref: "/katalog", closeLabel: t("pemohon.troli.close"), width: 760,
  });
}

