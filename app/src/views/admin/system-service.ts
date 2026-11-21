import { nextRef } from "../../core/ids";
import { Theme } from "../../core/theme";
import { mytYear, nowIso } from "../../core/time";
import type { SettingRow, ThemeTokenRow } from "../../core/types";
import { type Errors, type FormBody, formText } from "./fields";
import { type EditorDeps, FieldError, storeImage } from "./table-editor";

const HEX = /^#[0-9a-f]{6}$/i;
/** Placeholders a format setting keeps: a format that had {bil} or {ref} must still have it. */
const REQUIRED_PLACEHOLDERS = [/\{bil(?::\d+)?\}/, /\{ref\}/];

export interface Saved { ok: boolean; errors: Errors; values: Record<string, string> }
type Check = (raw: string, row: SettingRow) => string | null;

const SETTING_CHECKS: Record<string, Check> = {
  number: (raw) => (raw !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0 ? null : "admin.err.number"),
  color: (raw) => (HEX.test(raw) ? null : "admin.err.color"),
  format: (raw, row) => (REQUIRED_PLACEHOLDERS.some((mark) => mark.test(row.value) && !mark.test(raw)) ? "admin.err.format" : null),
};

/** Settings, theme tokens and UI text: validated, saved, audited. */
export class SystemEditor {
  constructor(private readonly deps: EditorDeps, private readonly settings: Map<string, string>) {}

  /** Next reference number for a format (ref_format style), or the QR token a {ref} format would produce. */
  async formatPreview(format: string): Promise<string> {
    const refs = await this.deps.repos.requests.refNos();
    const year = mytYear(new Date());
    if (/\{bil/.test(format)) return nextRef(format, year, refs);
    const ref = nextRef(this.settings.get("ref_format") ?? "{bil}", year, refs);
    return format.replaceAll("{tahun}", String(year)).replaceAll("{ref}", ref.replaceAll("/", "-"));
  }

  async previews(rows: SettingRow[], values: Record<string, string> = {}): Promise<Record<string, string>> {
    const formats = rows.filter((row) => row.type === "format");
    const texts = await Promise.all(formats.map((row) => this.formatPreview(values[row.key] ?? row.value)));
    return Object.fromEntries(formats.map((row, i) => [row.key, texts[i]]));
  }

  private async settingValue(row: SettingRow, form: FormBody): Promise<string> {
    if (row.type === "bool") return form[row.key] ? "true" : "false";
    if (row.type === "image") return (await storeImage(this.deps.media, row.key, form[row.key], "jenama", row.key)) ?? row.value;
    const raw = formText(form, row.key);
    const error = SETTING_CHECKS[row.type]?.(raw, row);
    if (error) throw new FieldError(row.key, error);
    return row.type === "color" ? raw.toUpperCase() : raw;
  }

  async saveSettings(form: FormBody): Promise<Saved & { rows: SettingRow[] }> {
    const rows = await this.deps.repos.settings.settings();
    const values: Record<string, string> = {};
    const errors: Errors = {};
    for (const row of rows) {
      try {
        values[row.key] = await this.settingValue(row, form);
      } catch (error) {
        if (!(error instanceof FieldError)) throw error;
        errors[row.key] = error.key;
        values[row.key] = formText(form, row.key);
      }
    }
    const ok = !Object.keys(errors).length;
    if (ok) await this.apply(rows.filter((row) => values[row.key] !== row.value).map((row) => row.key), values, "audit.admin.settings",
      (key, value) => this.deps.repos.settings.setSetting(key, value));
    return { ok, errors, values, rows };
  }

  async saveTheme(form: FormBody): Promise<Saved & { tokens: ThemeTokenRow[] }> {
    const tokens = await this.deps.repos.settings.themeTokens();
    const values: Record<string, string> = {};
    const errors: Errors = {};
    for (const token of tokens) {
      const raw = formText(form, `tok:${token.name}`);
      values[token.name] = raw.toUpperCase();
      if (raw !== "" && !HEX.test(raw)) errors[token.name] = "admin.err.color";
    }
    const resolved = new Theme(tokens.map((token) => ({ ...token, value: values[token.name] }))).resolved();
    for (const token of tokens) if (!errors[token.name] && !resolved.has(token.name)) errors[token.name] = "admin.err.derive";
    const ok = !Object.keys(errors).length;
    if (ok) await this.apply(tokens.filter((token) => values[token.name] !== token.value).map((token) => token.name), values, "audit.admin.theme",
      (name, value) => this.deps.repos.settings.setThemeToken(name, value));
    return { ok, errors, values, tokens };
  }

  async saveText(key: string, text: string): Promise<string | null> {
    if (!(await this.deps.repos.tables.row("ui_text", key))) return "admin.err.missing";
    if (!text.trim()) return "admin.err.required";
    await this.apply([key], { [key]: text }, "audit.admin.text", (name, value) => this.deps.repos.settings.setText(name, value));
    return null;
  }

  private async apply(changed: string[], values: Record<string, string>, auditKey: string, write: (key: string, value: string) => Promise<void>): Promise<void> {
    if (!changed.length) return;
    for (const key of changed) await write(key, values[key]);
    const { repos, t, actorId } = this.deps;
    await repos.audit.log(nowIso(), actorId, t(auditKey, { keys: changed.join(", ") }), changed.map((key) => `${key}=${values[key]}`).join("; ").slice(0, 500));
  }
}
