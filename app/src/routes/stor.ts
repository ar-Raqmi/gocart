import { type Context, Hono } from "hono";
import type { AppEnv } from "../app-env";
import { pageNumber } from "../core/paging";
import { nowIso } from "../core/time";
import type { RequestRow, TransitionRow, UserRow } from "../core/types";
import { type ActionPayload, Workflow, WorkflowError } from "../core/workflow";
import { requireRole } from "../middleware";
import { problemPage, render, setFlash } from "../ui/pages";
import { RECEIVE_ACTION } from "./pemohon";
import { fromStatuses, statusMap } from "../views/stor/format";
import { type NewStockForm, inventoryPage, newStockPage } from "../views/stor/inventory";
import { storHomePage } from "../views/stor/queue";
import { BLANK_FORM, type StorForm, type StorMode, storRequestPage } from "../views/stor/request";

type Ctx = Context<AppEnv>;
export const stor = new Hono<AppEnv>();

const guard = requireRole("stor");
for (const prefix of ["/stor"]) stor.use(`${prefix}/*`, guard);

const PHOTO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const STOCK_CODE = /^[A-Za-z0-9-]{1,32}$/;

stor.get("/stor", async (c) => {
  const { repos, t } = c.var;
  const [transitions, statuses] = await Promise.all([repos.workflow.transitions(), repos.workflow.statuses()]);
  const review = fromStatuses(transitions, c.var.user?.role_code ?? "", ["review"]);
  const queue = await repos.requests.listPage({ statuses: review }, pageNumber(c.req.query("page")));
  return render(c, { title: t("stor.title"), body: storHomePage({ t, queue, statuses: statusMap(statuses) }) });
});

function modeOf(actions: TransitionRow[]): StorMode {
  if (actions.some((row) => row.action === "review")) return "review";
  return actions.length ? "issue" : "view";
}

async function showRequest(c: Ctx, form: StorForm = BLANK_FORM, status: 200 | 422 = 200): Promise<Response> {
  const { repos, t, user, settings } = c.var;
  const request = await requestParam(c);
  if (!request || !user) return problemPage(c, 404);
  const [workflow, items, events, statuses] = await Promise.all([
    Workflow.load(repos, settings, t), repos.requests.items(request.id), repos.requests.events(request.id), repos.workflow.statuses(),
  ]);
  const actions = workflow.allowedActions(request, user).filter((row) => row.action !== RECEIVE_ACTION);
  const mode = modeOf(actions);
  const body = storRequestPage({ t, request, items, events, statuses: statusMap(statuses), actions, mode, back: mode === "review" ? "/stor" : "/stor/serahan", form });
  return render(c, { title: t("stor.detail.title", { ref: request.ref_no }), body }, status);
}

stor.get("/stor/permohonan/:id", (c) => showRequest(c));

/** qty_<itemId> fields -> { itemId: number } (blank boxes are left out so Workflow uses its default). */
function quantities(body: Record<string, unknown>): { typed: Record<number, string>; parsed: Record<number, number> } {
  const typed: Record<number, string> = {};
  for (const [key, value] of Object.entries(body)) {
    const match = /^qty_(\d+)$/.exec(key);
    if (match && typeof value === "string" && value.trim() !== "") typed[Number(match[1])] = value.trim();
  }
  return { typed, parsed: Object.fromEntries(Object.entries(typed).map(([id, value]) => [id, Number(value)])) };
}

/** Applies the `:action` route param to `request`: flashes `flashKey` and 303s to `next`, or returns the refusal. */
export async function applyAction(c: Ctx, request: RequestRow, payload: ActionPayload, flashKey: string, next: string): Promise<Response | WorkflowError> {
  const { repos, t, user, settings } = c.var;
  try {
    const result = await (await Workflow.load(repos, settings, t)).apply(request, c.req.param("action") ?? "", user as UserRow, payload);
    const label = (await repos.workflow.statuses()).find((row) => row.code === result.status)?.label ?? result.status;
    setFlash(c, "ok", t(flashKey, { ref: result.refNo, status: label }));
    return c.redirect(next, 303);
  } catch (error) {
    if (!(error instanceof WorkflowError)) throw error;
    return error;
  }
}

export function refusal(c: Ctx, error: WorkflowError): string {
  return c.var.t(`workflow.error.${error.code}`, { item: error.detail });
}

/** The request named by the `:id` route param (null when missing or signed out). */
export async function requestParam(c: Ctx): Promise<RequestRow | null> {
  return c.var.user ? c.var.repos.requests.find(Number(c.req.param("id"))) : null;
}

stor.post("/stor/permohonan/:id/:action", async (c) => {
  const request = await requestParam(c);
  if (!request) return problemPage(c, 404);
  const body = await c.req.parseBody();
  const note = typeof body.note === "string" ? body.note : "";
  const { typed, parsed } = quantities(body);
  const outcome = await applyAction(c, request, { note, quantities: parsed }, "stor.flash.done", `/stor/permohonan/${request.id}`);
  return outcome instanceof WorkflowError ? showRequest(c, { note, quantities: typed, error: refusal(c, outcome) }, 422) : outcome;
});

stor.get("/stor/inventori", async (c) => {
  const items = await c.var.repos.stock.list();
  return render(c, { title: c.var.t("stor.inv.title"), body: inventoryPage({ t: c.var.t, items, page: pageNumber(c.req.query("page")) }) });
});

stor.post("/stor/inventori/:id/baki", async (c) => {
  const { repos, t, user } = c.var;
  const item = await repos.stock.find(Number(c.req.param("id")));
  if (!item) return problemPage(c, 404);
  const typed = (await c.req.parseBody()).balance;
  const balance = typeof typed === "string" && typed.trim() !== "" ? Number(typed) : Number.NaN;
  if (!Number.isInteger(balance) || balance < 0) {
    setFlash(c, "error", t("stor.flash.balance.invalid", { code: item.code }));
    return c.redirect("/stor/inventori", 303);
  }
  await repos.stock.setBalance(item.id, balance);
  await repos.audit.log(nowIso(), user?.id ?? null, t("audit.stock.balance", { code: item.code, from: item.balance, to: balance }));
  setFlash(c, "ok", t("stor.flash.balance", { code: item.code, balance }));
  return c.redirect("/stor/inventori", 303);
});

const BLANK_STOCK: NewStockForm = { code: "", name: "", category_id: "", unit: "", balance: "0", error: "" };

async function showNewStock(c: Ctx, form: NewStockForm = BLANK_STOCK, status: 200 | 422 = 200): Promise<Response> {
  const { repos, t } = c.var;
  const [categories, suggestedCode] = await Promise.all([repos.settings.categories(), repos.stock.nextCode()]);
  return render(c, { title: t("stor.new.title"), body: newStockPage({ t, categories, form, suggestedCode }) }, status);
}

stor.get("/stor/inventori/baru", (c) => showNewStock(c));

function readStockForm(body: Record<string, unknown>): NewStockForm {
  const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string).trim() : "");
  return { code: text("code").toUpperCase(), name: text("name"), category_id: text("category_id"), unit: text("unit"), balance: text("balance"), error: "" };
}

/** First validation problem of a new stock item, as a copy key (empty when valid). */
async function stockProblem(c: Ctx, form: NewStockForm, photo: unknown): Promise<string> {
  if (!form.code || !form.name || !form.unit) return "stor.new.error.required";
  if (!STOCK_CODE.test(form.code)) return "stor.new.error.code";
  if (await c.var.repos.stock.findByCode(form.code)) return "stor.new.error.duplicate";
  const balance = Number(form.balance);
  if (form.balance === "" || !Number.isInteger(balance) || balance < 0) return "stor.new.error.balance";
  if (photo instanceof File && photo.size > 0 && !PHOTO_TYPES[photo.type]) return "stor.new.error.photo";
  return "";
}

/** Stores an uploaded photo under stok/<code>.<ext> in R2; null when none was sent. */
async function savePhoto(c: Ctx, code: string, photo: unknown): Promise<string | null> {
  if (!(photo instanceof File) || photo.size === 0) return null;
  const key = `stok/${code}.${PHOTO_TYPES[photo.type]}`;
  await c.env.MEDIA.put(key, await photo.arrayBuffer(), { httpMetadata: { contentType: photo.type } });
  return key;
}

stor.post("/stor/inventori/baru", async (c) => {
  const { repos, t, user } = c.var;
  const body = await c.req.parseBody();
  const form = readStockForm(body);
  const problem = await stockProblem(c, form, body.photo);
  if (problem) return showNewStock(c, { ...form, error: t(problem, { code: form.code }) }, 422);
  const imageKey = await savePhoto(c, form.code, body.photo);
  await repos.stock.create({ code: form.code, name: form.name, category_id: Number(form.category_id) || null, unit: form.unit, balance: Number(form.balance), image_key: imageKey });
  await repos.audit.log(nowIso(), user?.id ?? null, t("audit.stock.create", { code: form.code, name: form.name }));
  setFlash(c, "ok", t("stor.flash.created", { code: form.code }));
  return c.redirect("/stor/inventori", 303);
});
