import { type Context, Hono } from "hono";
import type { AppEnv } from "../app-env";
import { pageNumber } from "../core/paging";
import { Workflow, WorkflowError } from "../core/workflow";
import { requireRole } from "../middleware";
import { problemPage, render } from "../ui/pages";
import { applyAction, refusal, requestParam } from "./stor";
import { decidePage, kelulusanPage, selesaiPage } from "../views/pelulus/pages";
import { fromStatuses, statusMap } from "../views/stor/format";

type Ctx = Context<AppEnv>;
export const pelulus = new Hono<AppEnv>();

const guard = requireRole("pelulus");
for (const prefix of ["/kelulusan"]) pelulus.use(`${prefix}/*`, guard);

pelulus.get("/kelulusan", async (c) => {
  const { repos, t, user } = c.var;
  const role = user?.role_code ?? "";
  const [transitions, statuses] = await Promise.all([repos.workflow.transitions(), repos.workflow.statuses()]);
  const pending = await repos.requests.listPage({ statuses: fromStatuses(transitions, role) }, pageNumber(c.req.query("p")));
  return render(c, { title: t("pelulus.title"), body: kelulusanPage({ t, pending, statuses: statusMap(statuses) }) });
});

pelulus.get("/kelulusan/selesai", async (c) => {
  const { repos, t, user } = c.var;
  const role = user?.role_code ?? "";
  const [transitions, statuses, steps] = await Promise.all([repos.workflow.transitions(), repos.workflow.statuses(), repos.workflow.steps()]);
  const actions = transitions.filter((row) => row.role_code === role).map((row) => row.action);
  const decided = await repos.requests.listPage({ actedByRole: { role, actions } }, pageNumber(c.req.query("p")));
  return render(c, { title: t("nav.selesai"), body: selesaiPage({ t, decided, statuses: statusMap(statuses), steps }) });
});

async function showDecision(c: Ctx, note = "", error = "", status: 200 | 422 = 200): Promise<Response> {
  const { repos, t, user, settings } = c.var;
  const request = await requestParam(c);
  if (!request || !user) return problemPage(c, 404);
  const [workflow, statuses, items, events] = await Promise.all([
    Workflow.load(repos, settings, t), repos.workflow.statuses(), repos.requests.items(request.id), repos.requests.events(request.id),
  ]);
  const entry = { request, items, events };
  const body = decidePage({ t, entry, statuses: statusMap(statuses), actions: workflow.allowedActions(request, user), note, error });
  return render(c, { title: t("stor.detail.title", { ref: request.ref_no }), body }, status);
}

pelulus.get("/kelulusan/:id", (c) => showDecision(c));

pelulus.post("/kelulusan/:id/:action", async (c) => {
  const request = await requestParam(c);
  if (!request) return problemPage(c, 404);
  const typed = (await c.req.parseBody()).note;
  const note = typeof typed === "string" ? typed : "";
  const outcome = await applyAction(c, request, { note }, "pelulus.flash.done", "/kelulusan");
  return outcome instanceof WorkflowError ? showDecision(c, note, refusal(c, outcome), 422) : outcome;
});
