import type { Translate } from "../core/copy";
import { type HtmlValue, type SafeHtml, html } from "./html";
import { icon } from "./icons";

export interface InputOptions {
  name: string; value?: string | number; type?: string; placeholder?: string; icon?: string; required?: boolean;
  readonly?: boolean; autocomplete?: string; min?: number; max?: number;
}

/** `.field` wrapper: label + any control. */
export function field(label: string, control: HtmlValue, options: { required?: boolean; error?: string } = {}): SafeHtml {
  const mark = options.required ? html` <span class="req">*</span>` : "";
  const error = options.error ? html`<span class="field-error">${options.error}</span>` : "";
  return html`<label class="field"><span class="label">${label}${mark}</span>${control}${error}</label>`;
}

export function input(options: InputOptions): SafeHtml {
  const control = html`<input class="input" type="${options.type ?? "text"}" name="${options.name}" value="${options.value ?? ""}" placeholder="${options.placeholder ?? ""}" autocomplete="${options.autocomplete ?? "off"}"${options.min === undefined ? "" : html` min="${options.min}"`}${options.max === undefined ? "" : html` max="${options.max}"`}${options.required ? html` required` : ""}${options.readonly ? html` readonly` : ""}>`;
  return options.icon ? html`<span class="input-icon">${icon(options.icon)}${control}</span>` : control;
}

export interface SelectOption { value: string | number; label: string }

/** `autosubmit`: app.js submits the surrounding form when the choice changes (the form keeps its own button for no-JS). */
export function select(name: string, options: SelectOption[], selected: string | number = "", autosubmit = false): SafeHtml {
  return html`<select class="select" name="${name}"${autosubmit ? html` data-autosubmit` : ""}>${options.map((option) =>
    html`<option value="${option.value}"${String(option.value) === String(selected) ? html` selected` : ""}>${option.label}</option>`)}</select>`;
}

export function textarea(name: string, value = "", placeholder = ""): SafeHtml {
  return html`<textarea class="textarea" name="${name}" placeholder="${placeholder}">${value}</textarea>`;
}

/** Whole-number quantity box; `edit` marks an officer-editable cell. */
export function qtyInput(name: string, value: number, options: { max?: number; edit?: boolean } = {}): SafeHtml {
  return html`<input class="qty ${options.edit ? "edit" : ""}" type="number" inputmode="numeric" name="${name}" value="${value}" min="0"${options.max === undefined ? "" : html` max="${options.max}"`}>`;
}

export interface QtyStepperOptions { name?: string; value: number; min?: number; max?: number; label?: string }

/**
 * The one quantity control of the app: - / number box / +. app.js makes the buttons step (press-and-hold repeats,
 * accelerating; Up/Down arrows work in the box); without JS the buttons are hidden and the box is a plain number field.
 */
export function qtyStepper(t: Translate, options: QtyStepperOptions): SafeHtml {
  const min = options.min ?? 1;
  const step = (delta: 1 | -1, key: string, glyph: string) =>
    html`<button class="qs-btn" type="button" data-step="${delta}" aria-label="${t(key)}" title="${t(key)}">${icon(glyph)}</button>`;
  return html`<span class="qty-step" data-qty>${step(-1, "ui.qty.decrease", "minus")}<input class="qs-box" type="number" inputmode="numeric" name="${options.name ?? "qty"}" value="${options.value}" min="${min}"${options.max === undefined ? "" : html` max="${options.max}"`} step="1" aria-label="${options.label ?? t("ui.qty.label")}">${step(1, "ui.qty.increase", "plus")}</span>`;
}

export type ButtonVariant = "" | "primary" | "buku" | "seal" | "seal-solid" | "ghost" | "quiet";
/** `formaction` posts the surrounding form to another URL; `action` tags the button with the workflow action it fires. */
export interface ButtonOptions {
  variant?: ButtonVariant; size?: "" | "sm" | "xs"; icon?: string; name?: string; value?: string; confirm?: string; extra?: string;
  formaction?: string; action?: string;
}

function buttonClass(options: ButtonOptions): string {
  return ["btn", options.variant && `btn-${options.variant}`, options.size && `btn-${options.size}`, options.extra].filter(Boolean).join(" ");
}

/** ` name="value"` for each attribute that has a value (names are code constants, values are escaped). */
function attributes(pairs: Record<string, string | undefined>): SafeHtml[] {
  return Object.entries(pairs).filter((pair) => pair[1] !== undefined).map(([name, value]) => html` ${name}="${value}"`);
}

/** Submit button. `confirm` asks first when JS is on; the POST works without it. */
export function button(label: string, options: ButtonOptions = {}): SafeHtml {
  const extra = attributes({
    name: options.name, value: options.name ? options.value ?? "" : undefined, formaction: options.formaction,
    "data-action": options.action, "data-confirm": options.confirm,
  });
  return html`<button class="${buttonClass(options)}" type="submit"${extra}>${icon(options.icon ?? "")}<span>${label}</span></button>`;
}

export function linkButton(href: string, label: HtmlValue, options: ButtonOptions = {}): SafeHtml {
  return html`<a class="${buttonClass(options)}" href="${href}">${icon(options.icon ?? "")}<span>${label}</span></a>`;
}

/** A one-button POST form, for actions that need no other input. */
export function postButton(action: string, label: string, options: ButtonOptions = {}): SafeHtml {
  return html`<form class="inline-form" method="post" action="${action}">${button(label, options)}</form>`;
}

export interface ModalPage { title: string; body: HtmlValue; foot?: HtmlValue; closeHref: string; closeLabel: string; width?: number }

/**
 * Modal-as-page: design A's modals are their own GET pages here, drawn as a sheet laid on the leaf
 * (no scrim, no JS). The X is a plain link back to `closeHref`.
 */
export function modalPage(modal: ModalPage): SafeHtml {
  return html`<section class="modal is-page" style="width:${modal.width ?? 760}px">
  <div class="modal-head"><h2 class="h2">${modal.title}</h2><a class="x" href="${modal.closeHref}" title="${modal.closeLabel}" aria-label="${modal.closeLabel}">${icon("x")}</a></div>
  <div class="modal-body">${modal.body}</div>
  ${modal.foot ? html`<div class="modal-foot">${modal.foot}</div>` : ""}
</section>`;
}
