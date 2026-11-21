import { type Context, Hono } from "hono";
import type { AppEnv } from "../app-env";
import { pageNumber } from "../core/paging";
import type { TransitionRow } from "../core/types";
import { Workflow } from "../core/workflow";
import { requireRole } from "../middleware";
import { problemPage, render, setFlash } from "../ui/pages";
import { lastEvent, workflowMessage } from "../views/pemohon/shared";
import { fromStatuses, toStatuses } from "../views/stor/format";
import { SERAHAN_TABS, type SerahanTab, serahanPage } from "../views/stor/queue";
import { type ImbasData, type ScanPreview, imbasPage, selesaiPage } from "../views/stor/scan";
import { RECEIVE_ACTION, me, runAction, text, wholeNumber } from "./pemohon";

/** Handover desk of the Pegawai Stor: take the stock off the shelf (Ambil), give it over against the QR (Serah), done (Selesai). */
export const serahan = new Hono<AppEnv>();

type Ctx = Context<AppEnv>;
serahan.use("/stor/serahan/*", requireRole("stor"));

const PREPARE_ACTIONS = ["prepare", "mark_processing"];

/** Receive transitions this user's role may fire: their from_status = waiting at the counter, to_status = received. */
async function counter(c: Ctx): Promise<{ workflow: Workflow; transitions: TransitionRow[]; receives: TransitionRow[] }> {
  const { repos, settings, t } = c.var;
  const [transitions, statuses] = await Promise.all([repos.workflow.transitions(), repos.workflow.statuses()]);
  const receives = transitions.filter((row) => row.action === RECEIVE_ACTION && row.role_code === me(c).role_code);
  return { workflow: new Workflow(repos, { transitions, statuses, settings, t }), transitions, receives };
}

serahan.get("/stor/serahan", async (c) => {
  const { repos, t } = c.var;
  const { transitions } = await counter(c);
  const role = me(c).role_code;
  const statusesOf: Record<SerahanTab, string[]> = {
    ambil: fromStatuses(transitions, role, PREPARE_ACTIONS),
    serah: fromStatuses(transitions, role, [RECEIVE_ACTION]),
    selesai: toStatuses(transitions, [RECEIVE_ACTION], role),
  };
  const asked = c.req.query("tab");
  const tab = SERAHAN_TABS.find((entry) => entry === asked) ?? "ambil";
  const [requests, byStatus] = await Promise.all([repos.requests.listPage({ statuses: statusesOf[tab] }, pageNumber(c.req.query("page"))), repos.requests.countByStatus()]);
  const total = (codes: string[]) => codes.reduce((sum, code) => sum + (byStatus.get(code) ?? 0), 0);
  const counts = { ambil: total(statusesOf.ambil), serah: total(statusesOf.serah), selesai: total(statusesOf.selesai) };
  const items = await repos.requests.itemsOf(requests.rows.map((row) => row.id));
  return render(c, { title: t("stor.serahan.title"), body: serahanPage({ t, tab, requests, items, counts }) });
});

/** Token -> request preview, or an error message when the token is unknown or not waiting at this counter. */
async function lookup(c: Ctx, token: string): Promise<{ preview?: ScanPreview; error?: string }> {
  const { repos, t } = c.var;
  const request = await repos.requests.findByQrToken(token);
  if (!request) return { error: t("penerima.scan.unknown", { token }) };
  const [items, statuses] = await Promise.all([repos.requests.items(request.id), repos.workflow.statuses()]);
  const status = statuses.find((row) => row.code === request.status);
  const preview = { request, items, status };
  const { workflow } = await counter(c);
  const ready = workflow.allowedActions(request, me(c)).some((row) => row.action === RECEIVE_ACTION);
  return ready ? { preview } : { preview, error: t("penerima.scan.not_ready", { ref: request.ref_no, status: status?.label ?? request.status }) };
}

async function imbas(c: Ctx, values: Pick<ImbasData, "token" | "name" | "title">, error?: string, status: 200 | 422 = 200): Promise<Response> {
  const { t } = c.var;
  const { receives } = await counter(c);
  const found = values.token ? await lookup(c, values.token) : {};
  const receiveLabel = t(receives[0]?.label_key ?? "act.receive");
  const body = imbasPage(t, { ...values, receiveLabel, preview: found.preview, error: error ?? found.error });
  return render(c, { title: t("penerima.scan.page_title"), body }, status);
}

serahan.get("/stor/serahan/imbas", (c) => {
  const user = me(c);
  const query = (name: string, fallback: string) => (c.req.query(name) === undefined ? fallback : text(c.req.query(name)));
  return imbas(c, { token: query("token", ""), name: query("name", user.name), title: query("title", user.title) });
});

type ScanForm = Pick<ImbasData, "token" | "name" | "title">;

async function scanForm(c: Ctx): Promise<ScanForm> {
  const form = await c.req.parseBody();
  return { token: text(form.token), name: text(form.name), title: text(form.title) };
}

/** "Semak Token": shows the request behind a typed or scanned token. A POST so the form token never lands in a URL; changes nothing. */
serahan.post("/stor/serahan/imbas", async (c) => imbas(c, await scanForm(c)));

serahan.post("/stor/serahan/sahkan", async (c) => {
  const { repos, t } = c.var;
  const values = await scanForm(c);
  if (!values.token) return imbas(c, values, t("penerima.scan.token_required"), 422);
  if (!values.name) return imbas(c, values, t("penerima.scan.name_required"), 422);
  const request = await repos.requests.findByQrToken(values.token);
  if (!request) return imbas(c, values, undefined, 422);
  const note = t("penerima.receipt.note", { name: values.name, title: values.title });
  const outcome = await runAction(c, request, RECEIVE_ACTION, { note, receipt: { name: values.name, title: values.title, via: "qr" } });
  if (!outcome.ok) return imbas(c, values, workflowMessage(t, outcome.error), 422);
  setFlash(c, "ok", t("penerima.flash.received", { ref: request.ref_no }));
  return c.redirect(`/stor/serahan/selesai/${request.id}`, 303);
});

serahan.get("/stor/serahan/selesai/:id", async (c) => {
  const { repos, t } = c.var;
  const id = wholeNumber(c.req.param("id"));
  const request = id ? await repos.requests.find(id) : null;
  if (!request) return problemPage(c, 404);
  const [items, events, statuses] = await Promise.all([repos.requests.items(request.id), repos.requests.events(request.id), repos.workflow.statuses()]);
  const body = selesaiPage(t, { request, items, status: statuses.find((row) => row.code === request.status), receipt: lastEvent(events, RECEIVE_ACTION) });
  return render(c, { title: t("penerima.done.page_title"), body });
});
