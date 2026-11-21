import type { Translate } from "../../core/copy";
import { type SelectOption, field, select, textarea } from "../../ui/forms";
import { type HtmlValue, type SafeHtml, html } from "../../ui/html";
import type { FieldDef, FieldKind, OptionSource } from "./schema";

// Field kinds of the admin schema map: how each one is parsed from a form, drawn as a control and shown in a list.

export type Value = string | number | null;
export type Row = Record<string, Value>;
/** field name -> ui_text key of the message */
export type Errors = Record<string, string>;
export type OptionMap = Partial<Record<OptionSource, SelectOption[]>>;
export type FormBody = Record<string, string | File>;
export interface Parsed { value?: Value; error?: string }

const HEX = /^#[0-9a-f]{6}$/i;
const MONEY = /^\d+(\.\d{1,2})?$/;
export const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

export function formText(form: FormBody, name: string): string {
  const value = form[name];
  return typeof value === "string" ? value.trim() : "";
}

function parseNumber(raw: string, def: FieldDef, integer: boolean): Parsed {
  if (raw === "") return def.nullable ? { value: null } : { value: 0 };
  const value = Number(raw);
  if (!Number.isFinite(value) || (integer && !Number.isInteger(value))) return { error: "admin.err.number" };
  if (def.min !== undefined && value < def.min) return { error: "admin.err.min" };
  return { value };
}

function parseSelect(raw: string, def: FieldDef, options: OptionMap): Parsed {
  if (raw === "") return def.nullable ? { value: null } : { error: "admin.err.required" };
  const option = (options[def.options as OptionSource] ?? []).find((entry) => String(entry.value) === raw);
  return option ? { value: option.value } : { error: "admin.err.option" };
}

type Parser = (raw: string, def: FieldDef, options: OptionMap) => Parsed;

const PARSERS: Record<Exclude<FieldKind, "image">, Parser> = {
  text: (raw, def) => (def.pattern && raw && !new RegExp(def.pattern).test(raw) ? { error: "admin.err.pattern" } : { value: raw || (def.nullable ? null : "") }),
  longtext: (raw) => ({ value: raw }),
  copy: (raw) => ({ value: raw }),
  int: (raw, def) => parseNumber(raw, def, true),
  decimal: (raw, def) => parseNumber(raw, def, false),
  money: (raw) => (raw === "" ? { value: null } : MONEY.test(raw) ? { value: Math.round(Number(raw) * 100) } : { error: "admin.err.money" }),
  bool: (raw) => ({ value: raw ? 1 : 0 }),
  color: (raw, def) => (raw === "" && def.nullable ? { value: "" } : HEX.test(raw) ? { value: raw.toUpperCase() } : { error: "admin.err.color" }),
  select: parseSelect,
};

/** One submitted field -> stored value or an error key. Image fields are handled by the upload step. */
export function parseField(def: FieldDef, form: FormBody, options: OptionMap): Parsed {
  const raw = formText(form, def.name);
  if (def.required && raw === "" && def.kind !== "bool") return { error: "admin.err.required" };
  return PARSERS[def.kind as Exclude<FieldKind, "image">](raw, def, options);
}

export function money(sen: Value): string {
  return sen === null || sen === "" ? "" : (Number(sen) / 100).toFixed(2);
}

function numberInput(name: string, value: Value, step: string, min?: number): SafeHtml {
  return html`<input class="input" type="number" step="${step}" name="${name}" value="${value ?? ""}"${min === undefined ? "" : html` min="${min}"`}>`;
}

export function toggle(name: string, on: boolean, label: string): SafeHtml {
  return html`<span class="ad-toggle"><input type="checkbox" name="${name}" value="1"${on ? html` checked` : ""}><span>${label}</span></span>`;
}

export function colorInput(name: string, value: string, placeholder = ""): SafeHtml {
  return html`<span class="ad-color"><input type="color" value="${value || placeholder || "#000000"}" data-sync="${name}" aria-hidden="true" tabindex="-1"><input class="input mono" type="text" name="${name}" value="${value}" placeholder="${placeholder}" pattern="#[0-9A-Fa-f]{6}" maxlength="7" autocomplete="off"></span>`;
}

export function imageInput(name: string, key: Value, t: Translate): SafeHtml {
  const picture = key ? html`<img src="/media/${key}" alt="">` : html`<span class="muted small">${t("admin.photo.none")}</span>`;
  return html`<span class="ad-photo"><span class="ad-photo-img" data-preview="${name}">${picture}</span><input class="input" type="file" name="${name}" accept="${Object.keys(IMAGE_TYPES).join(",")}"><span class="small muted">${t("admin.photo.hint")}</span></span>`;
}

function selectOptions(def: FieldDef, options: OptionMap, t: Translate): SelectOption[] {
  const list = options[def.options as OptionSource] ?? [];
  return def.nullable || !def.required ? [{ value: "", label: t(`admin.none.${def.name}`) }, ...list] : list;
}

/** Form control for one field of the schema map. */
export function control(def: FieldDef, value: Value, options: OptionMap, t: Translate, locked = false): SafeHtml {
  const name = def.name;
  if (locked) return html`<input class="input mono" type="text" value="${value ?? ""}" readonly>`;
  switch (def.kind) {
    case "longtext": return textarea(name, String(value ?? ""));
    case "int": return numberInput(name, value, "1", def.min);
    case "decimal": return numberInput(name, value, "any", def.min);
    case "money": return html`<span class="ad-money"><span class="mono">RM</span><input class="input mono" type="text" inputmode="decimal" name="${name}" value="${money(value)}" placeholder="0.00"></span>`;
    case "bool": return toggle(name, Boolean(Number(value)), t("admin.yes"));
    case "select": return select(name, selectOptions(def, options, t), value ?? "");
    case "color": return colorInput(name, String(value ?? ""));
    case "image": return imageInput(name, value, t);
    default: return html`<input class="input" type="text" name="${name}" value="${value ?? ""}" autocomplete="off">`;
  }
}

export function formField(def: FieldDef, value: Value, options: OptionMap, t: Translate, error?: string, locked = false): SafeHtml {
  return field(t(def.label), control(def, value, options, t, locked), { required: def.required, error: error ? t(error) : undefined });
}

/** List-cell rendering of one field. */
export function display(def: FieldDef, row: Row, options: OptionMap, t: Translate): HtmlValue {
  const value = row[def.name];
  switch (def.kind) {
    case "bool": return html`<span class="ad-yn ${Number(value) ? "on" : ""}">${t(Number(value) ? "admin.yes" : "admin.no")}</span>`;
    case "select": return (options[def.options as OptionSource] ?? []).find((entry) => String(entry.value) === String(value))?.label ?? html`<span class="muted">—</span>`;
    case "money": return value === null ? html`<span class="muted">—</span>` : `RM ${money(value)}`;
    case "image": return value ? html`<img class="ad-thumb" src="/media/${value}" alt="" loading="lazy">` : html`<span class="ad-thumb blank"></span>`;
    case "color": return html`<span class="ad-swatch" style="background:${HEX.test(String(value)) ? value : "transparent"}"></span>`;
    default: return def.mono ? html`<span class="ref">${value ?? ""}</span>` : value ?? "";
  }
}
