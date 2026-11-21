import { type Context, Hono } from "hono";
import type { AppEnv } from "../app-env";
import type { RequestRow, UserRow } from "../core/types";
import { type ActionPayload, Workflow, type WorkflowAction, WorkflowError } from "../core/workflow";
import { requireRole } from "../middleware";
import { cartButton } from "../ui/components";
import type { HtmlValue } from "../ui/html";
import { problemPage, render, setFlash } from "../ui/pages";
import { pageNumber } from "../core/paging";
import { type KatalogFilter, katalogLinks, katalogPage } from "../views/pemohon/katalog";
import { permohonanDetailPage } from "../views/pemohon/permohonan-detail";
import { permohonanListPage } from "../views/pemohon/permohonan-list";
import { statusMap, workflowMessage } from "../views/pemohon/shared";
import { type TroliData, troliPage } from "../views/pemohon/troli";

export const pemohon = new Hono<AppEnv>();

type Ctx = Context<AppEnv>;
/** Workflow action codes used here (the only code-level vocabulary; labels and statuses are data). */
export const SUBMIT_ACTION = "submit" satisfies WorkflowAction;
export const RECEIVE_ACTION = "receive" satisfies WorkflowAction;

const guard = requireRole("pemohon");
for (const prefix of ["/katalog", "/troli", "/permohonan"]) pemohon.use(`${prefix}/*`, guard);

/** The signed-in user; every route here sits behind a role guard. */
export function me(c: Ctx): UserRow {
  if (!c.var.user) throw new Error("route reached without a signed-in user");
  return c.var.user;
}

/** A whole number >= 0 from a form/query value, or null. */
export function wholeNumber(value: unknown): number | null {
  return typeof value === "string" && /^\d{1,9}$/.test(value.trim()) ? Number(value) : null;
}

export function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export type Outcome = { ok: true; refNo: string } | { ok: false; error: WorkflowError };

/** Applies one workflow action as the signed-in user; a refusal comes back as a value, anything else still throws. */
export async function runAction(c: Ctx, request: RequestRow | null, action: string, payload: ActionPayload): Promise<Outcome> {
  const { repos, settings, t } = c.var;
  try {
    const workflow = await Workflow.load(repos, settings, t);
    return { ok: true, refNo: (await workflow.apply(request, action, me(c), payload)).refNo };
  } catch (error) {
    if (!(error instanceof WorkflowError)) throw error;
    return { ok: false, error };
  }
}

/** Render inside the shell with the cart badge (total units) in the masthead. */
async function show(c: Ctx, title: string, body: HtmlValue, status: 200 | 422 = 200): Promise<Response> {
  const count = await c.var.repos.requests.cartUnits(me(c).id);
  return render(c, { title, body, mastAction: cartButton(c.var.t, count) }, status);
}

/** Back to the catalogue with the same filter. No #item anchor: jumping the page to the plate lost the reader's place. */
function katalogHref(filter: KatalogFilter): string {
  return katalogLinks(filter)(filter.page);
}

pemohon.get("/katalog", async (c) => {
  const { repos, t } = c.var;
  const filter: KatalogFilter = { q: text(c.req.query("q")), categoryId: wholeNumber(c.req.query("kategori")) || null, page: pageNumber(c.req.query("page")) };
  const [items, categories, cart] = await Promise.all([
    repos.stock.listPage({ search: filter.q, categoryId: filter.categoryId ?? undefined }, filter.page), repos.settings.categories(), repos.requests.cart(me(c).id),
  ]);
  const body = katalogPage(t, { items, categories, cart: new Map(cart.map((line) => [line.stock_item_id, line.qty])), filter: { ...filter, page: items.page } });
  return show(c, t("pemohon.katalog.title"), body);
});

interface CartChange { ok: boolean; message: string }

/** Sets the cart quantity of one active stock item (0 removes it). */
async function setCartLine(c: Ctx, itemId: number | null, qty: number | null): Promise<CartChange> {
  const { repos, t } = c.var;
  const item = itemId ? await repos.stock.find(itemId) : null;
  if (!item || !item.active || qty === null) return { ok: false, message: t("pemohon.troli.flash.invalid") };
  await repos.requests.setCartItem(me(c).id, item.id, qty);
  return { ok: true, message: t(qty > 0 ? "pemohon.troli.flash.set" : "pemohon.troli.flash.removed", { item: item.name, qty }) };
}

/**
 * The answer to a cart change: JSON for app.js (`Accept: application/json`: the new badge numbers and the message
 * for its toast), otherwise the usual flash + 303 to `back`, which is what a browser without JS gets.
 */
async function cartReply(c: Ctx, change: CartChange, back: string): Promise<Response> {
  if (!(c.req.header("accept") ?? "").includes("application/json")) {
    setFlash(c, change.ok ? "ok" : "error", change.message);
    return c.redirect(back, 303);
  }
  const userId = me(c).id;
  const [count, lines] = await Promise.all([c.var.repos.requests.cartUnits(userId), c.var.repos.requests.cartCount(userId)]);
  return c.json({ ok: change.ok, count, lines, message: change.message }, change.ok ? 200 : 422);
}

pemohon.post("/troli/tambah", async (c) => {
  const form = await c.req.parseBody();
  const change = await setCartLine(c, wholeNumber(form.item), wholeNumber(form.qty));
  return cartReply(c, change, katalogHref({ q: text(form.q), categoryId: wholeNumber(form.kategori) || null, page: pageNumber(form.page) }));
});

async function troli(c: Ctx, data: Omit<TroliData, "lines"> = { purpose: "" }, status: 200 | 422 = 200): Promise<Response> {
  const lines = await c.var.repos.requests.cart(me(c).id);
  return show(c, c.var.t("pemohon.troli.title"), troliPage(c.var.t, { ...data, lines }), status);
}

pemohon.get("/troli", (c) => troli(c));

pemohon.post("/troli/kemaskini", async (c) => {
  const form = await c.req.parseBody();
  // The remove button sends `set` (0); Enter, the tick button and app.js send the typed `qty`.
  const change = await setCartLine(c, wholeNumber(form.item), text(form.set) ? wholeNumber(form.set) : wholeNumber(form.qty));
  return cartReply(c, change, "/troli");
});

pemohon.post("/troli/kosongkan", async (c) => {
  await c.var.repos.requests.clearCart(me(c).id);
  setFlash(c, "ok", c.var.t("pemohon.troli.flash.cleared"));
  return c.redirect("/troli", 303);
});

pemohon.post("/troli/hantar", async (c) => {
  const { repos, t } = c.var;
  const purpose = text((await c.req.parseBody()).purpose);
  const outcome = await runAction(c, null, SUBMIT_ACTION, { purpose });
  if (!outcome.ok) {
    const message = workflowMessage(t, outcome.error);
    return troli(c, outcome.error.code === "purpose_required" ? { purpose, purposeError: message } : { purpose, error: message }, 422);
  }
  const request = await repos.requests.findByRef(outcome.refNo);
  setFlash(c, "ok", t("pemohon.troli.flash.submitted", { ref: outcome.refNo }));
  return c.redirect(request ? `/permohonan/${request.id}` : "/permohonan", 303);
});

pemohon.get("/permohonan", async (c) => {
  const { repos, t } = c.var;
  const statuses = await repos.workflow.statuses();
  const q = text(c.req.query("q"));
  const wanted = text(c.req.query("status"));
  const status = statuses.some((row) => row.code === wanted) ? wanted : "";
  const rows = await repos.requests.listPage({ applicantId: me(c).id, statuses: status ? [status] : undefined, search: q }, pageNumber(c.req.query("page")));
  return show(c, t("pemohon.list.title"), permohonanListPage(t, { rows, statuses, q, status }));
});

/** The signed-in applicant's own request, or null (someone else's request is a 404, not a 403: no existence leak). */
async function ownRequest(c: Ctx): Promise<RequestRow | null> {
  const id = wholeNumber(c.req.param("id"));
  const request = id ? await c.var.repos.requests.find(id) : null;
  return request && request.applicant_id === me(c).id ? request : null;
}

pemohon.get("/permohonan/:id", async (c) => {
  const { repos, settings, t } = c.var;
  const request = await ownRequest(c);
  if (!request) return problemPage(c, 404);
  const [items, events, steps, statuses, transitions] = await Promise.all([
    repos.requests.items(request.id), repos.requests.events(request.id), repos.workflow.steps(), repos.workflow.statuses(), repos.workflow.transitions(),
  ]);
  const workflow = new Workflow(repos, { transitions, statuses, settings, t });
  const receive = workflow.allowedActions(request, me(c)).find((row) => row.action === RECEIVE_ACTION);
  const atCounter = Boolean(request.qr_token) && transitions.some((row) => row.action === RECEIVE_ACTION && row.from_status === request.status);
  const body = permohonanDetailPage(t, { request, items, events, steps, statuses: statusMap(statuses), receive, atCounter });
  return show(c, request.ref_no, body);
});

pemohon.post("/permohonan/:id/terima", async (c) => {
  const { t } = c.var;
  const request = await ownRequest(c);
  if (!request) return problemPage(c, 404);
  const { name, title } = me(c);
  const outcome = await runAction(c, request, RECEIVE_ACTION, { note: t("pemohon.detail.receive_event_note"), receipt: { name, title, via: "digital" } });
  if (outcome.ok) setFlash(c, "ok", t("pemohon.detail.flash.received", { ref: request.ref_no }));
  else setFlash(c, "error", workflowMessage(t, outcome.error));
  return c.redirect(`/permohonan/${request.id}`, 303);
});
