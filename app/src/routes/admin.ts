import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../app-env";
import { pageNumber, slicePage } from "../core/paging";
import { hashPassword } from "../core/password";
import { Theme } from "../core/theme";
import { requireRole } from "../middleware";
import { type HtmlValue, html } from "../ui/html";
import { logoUrl } from "../ui/layout";
import { problemPage, render, setFlash } from "../ui/pages";
import { dashboardPage } from "../views/admin/dashboard";
import { confirmPage, formPage, listPage } from "../views/admin/editor";
import { type FormBody, type Row, formText } from "../views/admin/fields";
import type { AdminView } from "../views/admin/frame";
import { KpiBoard } from "../views/admin/kpi";
import { auditPage, requestPage, requestsPage } from "../views/admin/records";
import { type TableDef, tableBySlug } from "../views/admin/schema";
import { settingsPage, textsPage, themePage } from "../views/admin/system";
import { SystemEditor } from "../views/admin/system-service";
import { type EditorDeps, TableEditor } from "../views/admin/table-editor";

type Ctx = Context<AppEnv>;
type Status = 200 | 403 | 404 | 422;

export const admin = new Hono<AppEnv>();

const guard = requireRole("admin");
const MAX_TEXT_ROWS = 150;
const MIN_PASSWORD = 8;

for (const prefix of ["/admin"]) admin.use(`${prefix}/*`, guard);

function view(c: Ctx): AdminView {
  return { t: c.var.t, path: c.req.path };
}

function show(c: Ctx, title: string, body: HtmlValue, status: Status = 200, sheetClass = ""): Promise<Response> {
  const page = html`${body}<script src="/assets/admin.js" defer></script>`;
  return render(c, { title, body: page, sheetClass, stylesheets: ["/assets/admin.css"] }, status);
}

function deps(c: Ctx): EditorDeps {
  return { repos: c.var.repos, copy: c.var.copy, t: c.var.t, media: c.env.MEDIA, actorId: c.var.user?.id ?? 0 };
}

function form(c: Ctx): Promise<FormBody> {
  return c.req.parseBody() as Promise<FormBody>;
}

// ---- Dashboard (design 16)
admin.get("/admin", async (c) => {
  const { repos, t, settings } = c.var;
  const [kpis, baselines, events, counts, statuses, audit] = await Promise.all([repos.kpi.kpis(), repos.kpi.baselines(), repos.kpi.eventTimes(),
    repos.requests.countByStatus(), repos.workflow.statuses(), repos.audit.recent(8)]);
  const requestCount = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const board = new KpiBoard({ kpis, baselines, events, requestCount, t });
  const model = { settings, cards: board.cards(), bars: board.stageBars(), total: board.total(), statuses, counts, audit, logo: logoUrl(settings) };
  return show(c, t("admin.dash.title"), dashboardPage(view(c), model), 200, "board");
});

// ---- Requests overview and audit log
admin.get("/admin/permohonan", async (c) => {
  const { repos, t } = c.var;
  const status = c.req.query("status") ?? "";
  const department = c.req.query("department") ?? "";
  const q = c.req.query("q") ?? "";
  const [rows, statuses, departments] = await Promise.all([
    repos.requests.listPage({ statuses: status ? [status] : undefined, search: q || undefined, departmentId: Number(department) || undefined }, pageNumber(c.req.query("page"))),
    repos.workflow.statuses(), repos.settings.departments()]);
  const model = { rows, statuses, departments: departments.map((row) => ({ value: row.id, label: row.name })), status, department, q };
  return show(c, t("admin.req.title"), requestsPage(view(c), model));
});

admin.get("/admin/permohonan/:id", async (c) => {
  const { repos } = c.var;
  const request = await repos.requests.find(Number(c.req.param("id")));
  if (!request) return problemPage(c, 404);
  const [items, events, steps, statuses] = await Promise.all([repos.requests.items(request.id), repos.requests.events(request.id), repos.workflow.steps(), repos.workflow.statuses()]);
  const model = { request, items, events, steps, statuses, status: statuses.find((row) => row.code === request.status) };
  return show(c, request.ref_no, requestPage(view(c), model));
});

admin.get("/admin/audit", async (c) => {
  const { repos, t } = c.var;
  const q = (c.req.query("q") ?? "").trim().toLowerCase();
  const actor = c.req.query("actor") ?? "";
  const from = c.req.query("from") ?? "";
  const to = c.req.query("to") ?? "";
  const [all, users] = await Promise.all([repos.audit.recent(2000), repos.users.list()]);
  const rows = all.filter((row) => (!q || `${row.action} ${row.detail} ${row.actor_name ?? ""}`.toLowerCase().includes(q))
    && (!actor || String(row.actor_id) === actor) && (!from || row.at.slice(0, 10) >= from) && (!to || row.at.slice(0, 10) <= to));
  const actors = users.map((user) => ({ value: user.id, label: user.name }));
  return show(c, t("admin.audit.title"), auditPage(view(c), { rows: slicePage(rows, pageNumber(c.req.query("page"))), q: c.req.query("q") ?? "", actor, actors, from, to }));
});

// ---- Settings, UI text, theme
function system(c: Ctx): SystemEditor {
  return new SystemEditor(deps(c), c.var.settings);
}

admin.get("/admin/tetapan", async (c) => {
  const rows = await c.var.repos.settings.settings();
  const model = { rows, values: {}, errors: {}, previews: await system(c).previews(rows) };
  return show(c, c.var.t("admin.settings.title"), settingsPage(view(c), model));
});

admin.get("/admin/tetapan/pratonton", async (c) => c.text(await system(c).formatPreview(c.req.query("v") ?? "")));

admin.post("/admin/tetapan", async (c) => {
  const editor = system(c);
  const saved = await editor.saveSettings(await form(c));
  if (saved.ok) {
    setFlash(c, "ok", c.var.t("admin.flash.saved"));
    return c.redirect("/admin/tetapan", 303);
  }
  const model = { rows: saved.rows, values: saved.values, errors: saved.errors, previews: await editor.previews(saved.rows, saved.values) };
  return show(c, c.var.t("admin.settings.title"), settingsPage(view(c), model), 422);
});

admin.get("/admin/teks", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  const module = c.req.query("module") ?? "";
  const [all, everything] = await Promise.all([c.var.repos.settings.texts(q), q ? c.var.repos.settings.texts() : null]);
  const modules = [...new Set((everything ?? all).map((row) => row.module))].sort();
  const found = module ? all.filter((row) => row.module === module) : all;
  const model = { rows: found.slice(0, MAX_TEXT_ROWS), total: found.length, shown: Math.min(found.length, MAX_TEXT_ROWS), q, module, modules };
  return show(c, c.var.t("admin.texts.title"), textsPage(view(c), model));
});

admin.post("/admin/teks", async (c) => {
  const body = await form(c);
  const key = formText(body, "key");
  const error = await system(c).saveText(key, typeof body.text === "string" ? body.text : "");
  setFlash(c, error ? "error" : "ok", c.var.t(error ?? "admin.flash.text", { key }));
  const back = new URLSearchParams({ q: formText(body, "q"), module: formText(body, "module") });
  return c.redirect(`/admin/teks?${back.toString()}#k-${encodeURIComponent(key)}`, 303);
});

async function showTheme(c: Ctx, values: Record<string, string> = {}, errors: Record<string, string> = {}, status: Status = 200): Promise<Response> {
  const [tokens, statuses] = await Promise.all([c.var.repos.settings.themeTokens(), c.var.repos.workflow.statuses()]);
  const model = { tokens, resolved: new Theme(tokens).resolved(), values, errors, statuses, themeCss: c.var.themeCss };
  return show(c, c.var.t("admin.theme.title"), themePage(view(c), model), status);
}

admin.get("/admin/tema", (c) => showTheme(c));

/** Live preview: the resolved colour of every token (derived shades included) for the values typed so far; saves nothing. */
admin.get("/admin/tema/pratonton", async (c) => {
  const tokens = await c.var.repos.settings.themeTokens();
  const typed = tokens.map((token) => ({ ...token, value: c.req.query(`tok:${token.name}`) ?? token.value }));
  return c.json(Object.fromEntries(new Theme(typed).resolved()));
});

admin.post("/admin/tema", async (c) => {
  const saved = await system(c).saveTheme(await form(c));
  if (!saved.ok) return showTheme(c, saved.values, saved.errors, 422);
  setFlash(c, "ok", c.var.t("admin.flash.theme"));
  return c.redirect("/admin/tema", 303);
});

// ---- Generic table editor (schema.ts)
function editorFor(c: Ctx, slug: string): TableEditor | null {
  const def = tableBySlug(slug);
  return def ? new TableEditor(def, deps(c)) : null;
}

function editor(c: Ctx): TableEditor | null {
  return editorFor(c, c.req.param("slug") ?? "");
}

function listPath(table: TableEditor): string {
  return `/admin/data/${table.def.slug}`;
}

admin.get("/admin/data/:slug", async (c) => {
  const table = editor(c);
  if (!table) return problemPage(c, 404);
  const query = { q: c.req.query("q"), sort: c.req.query("sort"), dir: c.req.query("dir") };
  const [rows, total, options] = await Promise.all([table.rows(query), table.rows(), table.options()]);
  const model = { def: table.def, pk: table.pk, rows: slicePage(rows, pageNumber(c.req.query("page"))), total: total.length, options, query };
  return show(c, c.var.t(table.def.title), listPage(view(c), model));
});

async function showForm(c: Ctx, table: TableEditor, id: string | null, row: Row, errors = {}, status: Status = 200, passwordError?: string): Promise<Response> {
  const model = { def: table.def, id, row, errors, options: await table.options(), passwordError };
  return show(c, c.var.t(table.def.title), formPage(view(c), model), status);
}

async function saveRow(c: Ctx, id: string | null): Promise<Response> {
  const table = editor(c);
  if (!table || (id === null && !table.def.create)) return problemPage(c, 404);
  if (id !== null && !(await table.row(id))) return problemPage(c, 404);
  const result = await table.save(id, await form(c));
  if (!result.ok) return showForm(c, table, id, result.row, result.errors, 422);
  setFlash(c, "ok", c.var.t("admin.flash.saved"));
  return c.redirect(listPath(table), 303);
}

admin.get("/admin/data/:slug/baru", async (c) => {
  const table = editor(c);
  if (!table?.def.create) return problemPage(c, 404);
  return showForm(c, table, null, table.blank());
});

admin.post("/admin/data/:slug/baru", (c) => saveRow(c, null));

admin.get("/admin/data/:slug/:id", async (c) => {
  const table = editor(c);
  const row = table ? await table.row(c.req.param("id")) : null;
  if (!table || !row) return problemPage(c, 404);
  return showForm(c, table, c.req.param("id"), row);
});

admin.post("/admin/data/:slug/:id", (c) => saveRow(c, c.req.param("id")));

admin.get("/admin/data/:slug/:id/padam", async (c) => {
  const table = editor(c);
  const row = table ? await table.row(c.req.param("id")) : null;
  if (!table || !row || table.def.remove === "none") return problemPage(c, 404);
  return show(c, c.var.t(table.def.title), confirmPage(view(c), table.def, c.req.param("id"), row));
});

admin.post("/admin/data/:slug/:id/padam", async (c) => {
  const table = editor(c);
  if (!table) return problemPage(c, 404);
  const error = await table.remove(c.req.param("id"));
  setFlash(c, error ? "error" : "ok", c.var.t(error ?? "admin.flash.removed"));
  return c.redirect(listPath(table), 303);
});

admin.post("/admin/data/pengguna/:id/kata-laluan", async (c) => {
  const table = new TableEditor(tableBySlug("pengguna") as TableDef, deps(c));
  const id = c.req.param("id");
  const row = await table.row(id);
  if (!row) return problemPage(c, 404);
  const body = await form(c);
  const password = typeof body.password === "string" ? body.password : "";
  const problem = password.length < MIN_PASSWORD ? "admin.err.pw_short" : password !== body.confirm ? "admin.err.pw_match" : null;
  if (problem) return showForm(c, table, id, row, {}, 422, problem);
  await c.var.repos.users.setPassword(Number(id), await hashPassword(password));
  await table.audit("audit.admin.password", row);
  setFlash(c, "ok", c.var.t("admin.flash.password", { name: String(row.name) }));
  return c.redirect(`/admin/data/pengguna/${id}`, 303);
});
