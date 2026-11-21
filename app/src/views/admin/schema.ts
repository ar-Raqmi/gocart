import type { EditableTable } from "../../core/repos/table-gateway";

// Field-schema map of the admin generic table editor: every editable table is described here once, as data.
// Labels are ui_text keys (seed/copy/admin.json); the editor, the validator and the list view all read this map.

export type FieldKind = "text" | "longtext" | "int" | "decimal" | "money" | "bool" | "select" | "color" | "image" | "copy";
export type OptionSource = "roles" | "departments" | "categories" | "statuses" | "colorTokens" | "actions" | "stampStyles" | "kpiModes";
export type RuleName = "transition" | "stockLevels" | "notSelf";

export interface FieldDef {
  name: string; kind: FieldKind; label: string;
  required?: boolean; nullable?: boolean; createOnly?: boolean; list?: boolean;
  /** Regex source the trimmed value must match; the error text is admin.err.pattern.<name>. */
  pattern?: string;
  min?: number;
  /** value a new-row form starts with */
  initial?: string | number;
  /** list cell drawn as a mono reference (codes, paths) */
  mono?: boolean;
  options?: OptionSource;
  /** copy fields: the column holding the ui_text key, and the key a new row gets ({column} filled from the row). */
  keyColumn?: string; keyTemplate?: string;
  /** image fields: R2 key prefix. */
  prefix?: string;
}

export interface TableDef {
  slug: string; table: EditableTable; group: string; title: string; lede: string;
  fields: FieldDef[]; search: string[]; order: string; display: string;
  create: boolean; remove: "deactivate" | "delete" | "none";
  preview?: "stamp";
  rules?: RuleName[];
}

/** Stamp shapes kit.css draws (`.stamp.ss-<style>`). */
export const STAMP_STYLES = ["semakan", "kelulusan", "disyor", "lulus", "proses", "sedia", "selesai", "tolak"] as const;
export const KPI_MODES = ["computed", "manual"] as const;

const CODE = "^[a-z][a-z0-9_]*$";
const sort: FieldDef = { name: "sort", kind: "int", label: "admin.f.sort", list: true };
const role: FieldDef = { name: "role_code", kind: "select", label: "admin.f.role", options: "roles", required: true, list: true };
/** An upper-case reference code column (department code, stock code). */
const refCode = (label: string, pattern: string, required = false): FieldDef => ({ name: "code", kind: "text", mono: true, label, pattern, required, list: true });
/** A lower-case code that is the primary key: set once when the row is created. */
const lowerCode: FieldDef = { name: "code", kind: "text", mono: true, label: "admin.f.code", required: true, createOnly: true, pattern: CODE, list: true };
const active: FieldDef = { name: "active", kind: "bool", label: "admin.f.active", list: true, initial: 1 };

export const TABLES: TableDef[] = [
  { slug: "jabatan", table: "departments", group: "data", title: "admin.t.departments", lede: "admin.t.departments.lede", order: "name", display: "name",
    search: ["code", "name"], create: true, remove: "deactivate", fields: [
      refCode("admin.f.code", "^[A-Z0-9-]{1,12}$"),
      { name: "name", kind: "text", label: "admin.f.dept_name", required: true, list: true }, active] },
  { slug: "kategori", table: "categories", group: "data", title: "admin.t.categories", lede: "admin.t.categories.lede", order: "sort", display: "name",
    search: ["name"], create: true, remove: "delete", fields: [
      { name: "name", kind: "text", label: "admin.f.category_name", required: true, list: true }, sort] },
  { slug: "pengguna", table: "users", group: "data", title: "admin.t.users", lede: "admin.t.users.lede", order: "id", display: "name",
    search: ["staff_no", "name", "title"], create: true, remove: "deactivate", rules: ["notSelf"], fields: [
      { name: "staff_no", kind: "text", mono: true, label: "admin.f.staff_no", required: true, pattern: "^[A-Z0-9-]{3,20}$", list: true },
      { name: "name", kind: "text", label: "admin.f.user_name", required: true, list: true },
      { name: "title", kind: "text", label: "admin.f.user_title" },
      { name: "department_id", kind: "select", label: "admin.f.department", options: "departments", nullable: true, list: true },
      role,
      active, { name: "demo", kind: "bool", label: "admin.f.demo", list: true }] },
  { slug: "stok", table: "stock_items", group: "data", title: "admin.t.stock", lede: "admin.t.stock.lede", order: "sort", display: "name",
    search: ["code", "name", "spec"], create: true, remove: "deactivate", rules: ["stockLevels"], fields: [
      { name: "image_key", kind: "image", label: "admin.f.photo", prefix: "stok", list: true },
      refCode("admin.f.stock_code", "^[A-Z0-9-]{2,20}$", true),
      { name: "name", kind: "text", label: "admin.f.stock_name", required: true, list: true },
      { name: "category_id", kind: "select", label: "admin.f.category", options: "categories", nullable: true, list: true },
      { name: "unit", kind: "text", label: "admin.f.unit", required: true },
      { name: "colour", kind: "text", label: "admin.f.colour" },
      { name: "spec", kind: "longtext", label: "admin.f.spec" },
      { name: "unit_price_sen", kind: "money", label: "admin.f.price", nullable: true, list: true },
      { name: "balance", kind: "int", label: "admin.f.balance", min: 0, list: true },
      { name: "min_level", kind: "int", label: "admin.f.min_level", min: 0 },
      { name: "warn_level", kind: "int", label: "admin.f.warn_level", min: 0 }, active, sort] },
  { slug: "status", table: "statuses", group: "aliran", title: "admin.t.statuses", lede: "admin.t.statuses.lede", order: "sort", display: "label",
    search: ["code", "label"], create: true, remove: "delete", preview: "stamp", fields: [
      lowerCode,
      { name: "label", kind: "text", label: "admin.f.status_label", required: true },
      { name: "stamp_style", kind: "select", label: "admin.f.stamp_style", options: "stampStyles", required: true },
      { name: "color_token", kind: "select", label: "admin.f.color_token", options: "colorTokens", required: true },
      { name: "step_no", kind: "int", label: "admin.f.step_no", min: 0, list: true },
      { name: "is_terminal", kind: "bool", label: "admin.f.is_terminal", list: true }, sort] },
  { slug: "langkah", table: "workflow_steps", group: "aliran", title: "admin.t.steps", lede: "admin.t.steps.lede", order: "no", display: "title",
    search: ["title", "actor_label"], create: true, remove: "delete", fields: [
      { name: "no", kind: "int", label: "admin.f.step_no", required: true, createOnly: true, min: 1, list: true },
      { name: "title", kind: "text", label: "admin.f.step_title", required: true, list: true },
      { name: "actor_label", kind: "text", label: "admin.f.actor_label", list: true },
      { ...role, required: false, nullable: true }] },
  { slug: "peralihan", table: "transitions", group: "aliran", title: "admin.t.transitions", lede: "admin.t.transitions.lede", order: "sort", display: "action",
    search: ["from_status", "action", "role_code", "to_status"], create: true, remove: "delete", rules: ["transition"], fields: [
      { name: "from_status", kind: "select", label: "admin.f.from_status", options: "statuses", nullable: true, list: true },
      { name: "action", kind: "select", label: "admin.f.action", options: "actions", required: true, list: true },
      role,
      { name: "to_status", kind: "select", label: "admin.f.to_status", options: "statuses", required: true, list: true },
      { name: "label_text", kind: "copy", label: "admin.f.button_label", keyColumn: "label_key", keyTemplate: "act.{action}", required: true, list: true },
      { name: "needs_note", kind: "bool", label: "admin.f.needs_note" }, sort] },
  { slug: "peranan", table: "roles", group: "aliran", title: "admin.t.roles", lede: "admin.t.roles.lede", order: "sort", display: "code",
    search: ["code"], create: false, remove: "none", fields: [
      { name: "code", kind: "text", mono: true, label: "admin.f.code", createOnly: true, list: true },
      { name: "label_text", kind: "copy", label: "admin.f.role_label", keyColumn: "label_key", keyTemplate: "role.{code}.label", required: true, list: true },
      { name: "sub_text", kind: "copy", label: "admin.f.role_sub", keyTemplate: "role.{code}.sub" },
      { name: "desc_text", kind: "copy", label: "admin.f.role_desc", keyTemplate: "role.{code}.desc" }, sort] },
  { slug: "navigasi", table: "nav_items", group: "aliran", title: "admin.t.nav", lede: "admin.t.nav.lede", order: "sort", display: "path",
    search: ["role_code", "path", "icon"], create: true, remove: "delete", fields: [
      role,
      { name: "path", kind: "text", mono: true, label: "admin.f.path", required: true, pattern: "^/[a-z0-9/_-]*$", list: true },
      { name: "label_text", kind: "copy", label: "admin.f.nav_label", keyColumn: "label_key", keyTemplate: "nav.{role_code}.{sort}", required: true, list: true },
      { name: "also", kind: "text", mono: true, label: "admin.f.nav_also", pattern: "^(/[a-z0-9/_-]*( /[a-z0-9/_-]*)*)?$" },
      { name: "icon", kind: "text", label: "admin.f.icon", pattern: "^[a-z-]*$", list: true }, sort] },
  { slug: "kpi", table: "kpis", group: "kpi", title: "admin.t.kpis", lede: "admin.t.kpis.lede", order: "sort", display: "code",
    search: ["code", "target"], create: true, remove: "delete", fields: [
      lowerCode,
      { name: "label_text", kind: "copy", label: "admin.f.kpi_label", keyColumn: "label_key", keyTemplate: "kpi.{code}.label", required: true, list: true },
      { name: "note_text", kind: "copy", label: "admin.f.kpi_note", keyColumn: "note_key", keyTemplate: "kpi.{code}.note" },
      { name: "target", kind: "text", label: "admin.f.target", list: true },
      { name: "baseline", kind: "text", label: "admin.f.baseline" },
      { name: "unit", kind: "text", label: "admin.f.unit" },
      { name: "mode", kind: "select", label: "admin.f.mode", options: "kpiModes", required: true, list: true },
      { name: "manual_value", kind: "text", label: "admin.f.manual_value", nullable: true, list: true }, sort] },
  { slug: "garis-dasar", table: "stage_baselines", group: "kpi", title: "admin.t.baselines", lede: "admin.t.baselines.lede", order: "sort", display: "stage",
    search: ["stage"], create: true, remove: "delete", fields: [
      { name: "stage", kind: "text", mono: true, label: "admin.f.stage", required: true, createOnly: true, pattern: CODE, list: true },
      { name: "label_text", kind: "copy", label: "admin.f.stage_label", keyColumn: "label_key", keyTemplate: "stage.{stage}.label", required: true, list: true },
      { name: "manual_hours", kind: "decimal", label: "admin.f.manual_hours", min: 0, list: true },
      { name: "from_action", kind: "select", label: "admin.f.from_action", options: "actions", nullable: true, list: true },
      { name: "to_action", kind: "select", label: "admin.f.to_action", options: "actions", nullable: true, list: true }, sort] },
];

export function tableBySlug(slug: string): TableDef | undefined {
  return TABLES.find((def) => def.slug === slug);
}

/** Index tabs of the admin panel: fixed pages, then one tab per table group with the tables as sub-links. */
export interface AdminSection { key: string; path: string; label: string; links?: { path: string; label: string }[] }

const SYSTEM_LINKS = [
  { path: "/admin/tetapan", label: "admin.tab.settings" }, { path: "/admin/teks", label: "admin.tab.texts" }, { path: "/admin/tema", label: "admin.tab.theme" },
];

function groupLinks(group: string): { path: string; label: string }[] {
  return TABLES.filter((def) => def.group === group).map((def) => ({ path: `/admin/data/${def.slug}`, label: def.title }));
}

export const ADMIN_SECTIONS: AdminSection[] = [
  { key: "dash", path: "/admin", label: "admin.tab.dash" },
  { key: "requests", path: "/admin/permohonan", label: "admin.tab.requests" },
  { key: "audit", path: "/admin/audit", label: "admin.tab.audit" },
  { key: "system", path: "/admin/tetapan", label: "admin.tab.system", links: SYSTEM_LINKS },
  ...["data", "aliran", "kpi"].map((group) => ({ key: group, path: groupLinks(group)[0].path, label: `admin.tab.${group}`, links: groupLinks(group) })),
];
