import type { Copy, Translate } from "../../core/copy";
import { randomToken } from "../../core/password";
import type { Repos } from "../../core/repos";
import { EDITABLE_TABLES } from "../../core/repos/table-gateway";
import { nowIso } from "../../core/time";
import type { SelectOption } from "../../ui/forms";
import { type Errors, type FormBody, IMAGE_TYPES, type OptionMap, type Row, type Value, parseField } from "./fields";
import { WORKFLOW_ACTIONS } from "../../core/workflow";
import { type FieldDef, KPI_MODES, type OptionSource, type RuleName, STAMP_STYLES, type TableDef } from "./schema";

export interface EditorDeps { repos: Repos; copy: Copy; t: Translate; media: R2Bucket; actorId: number }
export interface SaveResult { ok: boolean; errors: Errors; row: Row }
export interface ListQuery { q?: string; sort?: string; dir?: string }

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const UNIQUE = /UNIQUE constraint failed: \w+\.(\w+)/;

type Loader = (deps: EditorDeps) => Promise<SelectOption[]>;
const LOADERS: Record<OptionSource, Loader> = {
  roles: async ({ repos, t }) => (await repos.settings.roles()).map((role) => ({ value: role.code, label: t(role.label_key) })),
  departments: async ({ repos }) => (await repos.settings.departments()).map((row) => ({ value: row.id, label: row.name })),
  categories: async ({ repos }) => (await repos.settings.categories()).map((row) => ({ value: row.id, label: row.name })),
  statuses: async ({ repos }) => (await repos.workflow.statuses()).map((row) => ({ value: row.code, label: row.label })),
  colorTokens: async ({ repos }) => {
    const names = new Set((await repos.settings.themeTokens()).map((token) => token.name));
    return [...names].filter((name) => names.has(`${name}-tint`)).map((name) => ({ value: name, label: name }));
  },
  actions: async ({ t }) => WORKFLOW_ACTIONS.map((code) => ({ value: code, label: `${code} · ${t(`admin.action.${code}`)}` })),
  stampStyles: async ({ t }) => STAMP_STYLES.map((style) => ({ value: style, label: t(`admin.stamp.${style}`) })),
  kpiModes: async ({ t }) => KPI_MODES.map((mode) => ({ value: mode, label: t(`admin.mode.${mode}`) })),
};

function fill(template: string, row: Row): string {
  return template.replace(/\{(\w+)\}/g, (_match, column: string) => String(row[column] ?? ""));
}

/** Cross-field checks named in the schema map. */
const RULES: Record<RuleName, (values: Row, errors: Errors, existing: Row | null, actorId: number) => void> = {
  transition: (values, errors) => {
    if ((values.action === "submit") !== (values.from_status === null)) errors.from_status = "admin.err.transition_from";
    if (values.from_status !== null && values.from_status === values.to_status) errors.to_status = "admin.err.transition_loop";
  },
  stockLevels: (values, errors) => {
    if (Number(values.warn_level) < Number(values.min_level)) errors.warn_level = "admin.err.levels";
  },
  notSelf: (values, errors, existing, actorId) => {
    if (existing?.id !== actorId) return;
    if (values.active === 0) errors.active = "admin.err.self";
    if (values.role_code !== existing.role_code) errors.role_code = "admin.err.self";
  },
};

/** Generic list/create/edit/remove over one table of the schema map; every write is audited. */
export class TableEditor {
  constructor(readonly def: TableDef, private readonly deps: EditorDeps) {}

  private get copyFields(): FieldDef[] {
    return this.def.fields.filter((field) => field.kind === "copy");
  }

  get pk(): string {
    return EDITABLE_TABLES[this.def.table];
  }

  idOf(row: Row): string {
    return String(row[this.pk]);
  }

  async options(): Promise<OptionMap> {
    const sources = [...new Set(this.def.fields.flatMap((def) => (def.options ? [def.options] : [])))];
    const lists = await Promise.all(sources.map((source) => LOADERS[source](this.deps)));
    return Object.fromEntries(sources.map((source, i) => [source, lists[i]]));
  }

  private copyKey(def: FieldDef, row: Row): string {
    return String((def.keyColumn && row[def.keyColumn]) || fill(def.keyTemplate ?? "", row));
  }

  /** Copy fields carry their ui_text, so lists and forms read row[field] like any column. */
  private hydrate(row: Row): Row {
    const { copy, t } = this.deps;
    for (const def of this.copyFields) {
      const key = this.copyKey(def, row);
      row[def.name] = copy.has(key) ? t(key) : "";
    }
    return row;
  }

  async rows(query: ListQuery = {}): Promise<Row[]> {
    const rows = (await this.deps.repos.tables.rows<Row>(this.def.table, this.def.order)).map((row) => this.hydrate(row));
    const needle = (query.q ?? "").trim().toLowerCase();
    const columns = [...this.def.search, ...this.copyFields.map((def) => def.name)];
    const found = needle ? rows.filter((row) => columns.some((column) => String(row[column] ?? "").toLowerCase().includes(needle))) : rows;
    const sort = this.def.fields.some((def) => def.name === query.sort) ? (query.sort as string) : "";
    if (!sort) return found;
    const sign = query.dir === "desc" ? -1 : 1;
    return found.sort((a, b) => sign * String(a[sort] ?? "").localeCompare(String(b[sort] ?? ""), "ms", { numeric: true }));
  }

  /** A new-row form starts from the schema's initial values (e.g. active = 1). */
  blank(): Row {
    return Object.fromEntries(this.def.fields.flatMap((def) => (def.initial === undefined ? [] : [[def.name, def.initial]])));
  }

  async row(id: string): Promise<Row | null> {
    const row = await this.deps.repos.tables.row<Row>(this.def.table, id);
    return row ? this.hydrate(row) : null;
  }

  private parse(form: FormBody, options: OptionMap, existing: Row | null): { values: Row; texts: Row; errors: Errors } {
    const values: Row = {};
    const texts: Row = {};
    const errors: Errors = {};
    for (const def of this.def.fields) {
      if (def.kind === "image" || (def.createOnly && existing)) continue;
      const parsed = parseField(def, form, options);
      if (parsed.error) errors[def.name] = parsed.error;
      else (def.kind === "copy" ? texts : values)[def.name] = parsed.value as Value;
    }
    for (const rule of this.def.rules ?? []) RULES[rule](values, errors, existing, this.deps.actorId);
    return { values, texts, errors };
  }

  private async uploads(form: FormBody, values: Row, existing: Row | null): Promise<string[]> {
    const stored: string[] = [];
    for (const def of this.def.fields.filter((field) => field.kind === "image")) {
      const key = await storeImage(this.deps.media, def.name, form[def.name], def.prefix ?? "media", String(values.code ?? existing?.code ?? "item"));
      if (key) stored.push((values[def.name] = key));
    }
    return stored;
  }

  private async saveTexts(texts: Row, row: Row): Promise<void> {
    const { repos, copy } = this.deps;
    for (const def of this.copyFields) {
      const key = this.copyKey(def, row);
      if (copy.has(key)) await repos.settings.setText(key, String(texts[def.name] ?? ""));
      else await repos.tables.insert("ui_text", { key, text: String(texts[def.name] ?? ""), module: "admin", note: "" });
    }
  }

  /** New keys for copy fields whose key column is still empty (new rows, or rows seeded without a key). */
  private assignKeys(values: Row, existing: Row | null): void {
    for (const def of this.copyFields.filter((field) => field.keyColumn)) {
      const column = def.keyColumn as string;
      if (!existing?.[column]) values[column] = fill(def.keyTemplate ?? "", { ...existing, ...values });
    }
  }

  async save(id: string | null, form: FormBody): Promise<SaveResult> {
    const existing = id === null ? null : await this.row(id);
    const { values, texts, errors } = this.parse(form, await this.options(), existing);
    const row = { ...existing, ...values, ...texts };
    if (Object.keys(errors).length) return { ok: false, errors, row };
    let stored: string[] = [];
    try {
      stored = await this.uploads(form, values, existing);
      this.assignKeys(values, existing);
      if (existing) await this.deps.repos.tables.update(this.def.table, id as string, values);
      else await this.deps.repos.tables.insert(this.def.table, values);
    } catch (error) {
      for (const key of stored) await this.deps.media.delete(key);
      return { ok: false, errors: this.explain(error), row };
    }
    await this.saveTexts(texts, { ...existing, ...values });
    await this.audit(existing ? "audit.admin.update" : "audit.admin.create", { ...existing, ...values }, Object.keys({ ...values, ...texts }).join(", "));
    return { ok: true, errors, row };
  }

  private explain(error: unknown): Errors {
    if (error instanceof FieldError) return { [error.field]: error.key };
    const unique = UNIQUE.exec(String(error));
    if (unique) return { [unique[1]]: "admin.err.unique" };
    throw error;
  }

  /** Deactivate/activate for tables with an `active` column, otherwise delete (refused while referenced). */
  async remove(id: string): Promise<string | null> {
    const existing = await this.row(id);
    if (!existing || this.def.remove === "none") return "admin.err.missing";
    if (this.def.remove === "deactivate") {
      const next = Number(existing.active) ? 0 : 1;
      if (this.def.rules?.includes("notSelf") && existing.id === this.deps.actorId) return "admin.err.self";
      await this.deps.repos.tables.update(this.def.table, id, { active: next });
      await this.audit(next ? "audit.admin.activate" : "audit.admin.deactivate", existing);
      return null;
    }
    try {
      await this.deps.repos.tables.remove(this.def.table, id);
    } catch (error) {
      if (/FOREIGN KEY/.test(String(error))) return "admin.err.in_use";
      throw error;
    }
    await this.audit("audit.admin.delete", existing);
    return null;
  }

  async audit(key: string, row: Row, detail = ""): Promise<void> {
    const { repos, t, actorId } = this.deps;
    const name = String(row[this.def.display] ?? row[this.pk] ?? "");
    await repos.audit.log(nowIso(), actorId, t(key, { table: t(this.def.title), name }), detail);
  }
}

/** Puts an uploaded photo into R2 under `<prefix>/<stem>-<random>.<ext>`; null when no file was chosen. */
export async function storeImage(media: R2Bucket, name: string, file: string | File | undefined, prefix: string, stem: string): Promise<string | null> {
  if (!(file instanceof File) || file.size === 0) return null;
  const ext = IMAGE_TYPES[file.type];
  if (!ext || file.size > MAX_IMAGE_BYTES) throw new FieldError(name, "admin.err.image");
  const key = `${prefix}/${stem.replace(/[^A-Za-z0-9-]/g, "")}-${randomToken(4)}.${ext}`;
  await media.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
  return key;
}

export class FieldError extends Error {
  constructor(readonly field: string, readonly key: string) {
    super(`${field}: ${key}`);
  }
}
