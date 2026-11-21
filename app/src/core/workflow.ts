import type { Translate } from "./copy";
import { nextRef } from "./ids";
import type { Repos } from "./repos";
import type { Receipt } from "./repos/request-repo";
import { type Clock, mytYear, systemClock, toMytIso } from "./time";
import type { RequestItemRow, RequestRow, StatusRow, TransitionRow, UserRow } from "./types";

export type WorkflowErrorCode = "wrong_role" | "wrong_status" | "note_required" | "purpose_required" | "empty_cart" | "invalid_quantity" | "insufficient_stock" | "stale";
/** The only code-level vocabulary of the workflow; statuses, roles, labels and which transition uses which action are data. */
export const WORKFLOW_ACTIONS = ["submit", "review", "approve", "reject", "mark_processing", "prepare", "receive"] as const;
export type WorkflowAction = (typeof WORKFLOW_ACTIONS)[number];
/** `receipt` (receive only): who took the goods and how; defaults to the acting user confirming digitally. */
export interface ActionPayload { note?: string; purpose?: string; quantities?: Record<number, number>; remarks?: Record<number, string>; receipt?: Receipt }
export interface ActionResult { refNo: string; status: string }
export interface WorkflowConfig { transitions: TransitionRow[]; statuses: StatusRow[]; settings: Map<string, string>; t: Translate; clock?: Clock }

/** A refused action. `code` maps to ui_text key `workflow.error.<code>`; `detail` names the offending item. */
export class WorkflowError extends Error {
  constructor(readonly code: WorkflowErrorCode, readonly detail = "") {
    super(detail ? `${code}: ${detail}` : code);
  }
}

interface Effect { request: RequestRow; items: RequestItemRow[]; payload: ActionPayload }
type EffectBuilder = (effect: Effect) => D1PreparedStatement[];

/** The role every request is owned by: such a user may only read or act on requests they submitted. */
export const OWNER_ROLE = "pemohon";
const SUBMIT = "submit" satisfies WorkflowAction;
const RECEIVE = "receive" satisfies WorkflowAction;

/** Read rule shared by pages, documents and actions: officers see every request, an owner-role user only their own. */
export function mayRead(request: RequestRow, user: UserRow): boolean {
  return user.role_code !== OWNER_ROLE || request.applicant_id === user.id;
}

function isAction(action: string): action is WorkflowAction {
  return (WORKFLOW_ACTIONS as readonly string[]).includes(action);
}

/**
 * Request state machine. Statuses, transitions, roles and labels are rows in D1; the action codes
 * (WORKFLOW_ACTIONS) are the only vocabulary in code.
 */
export class Workflow {
  private readonly clock: Clock;
  private readonly effects: Record<Exclude<WorkflowAction, "submit">, EffectBuilder> = {
    review: (effect) => this.review(effect),
    approve: ({ request }) => [this.repos.requests.prepareCopyQty(request.id, "qty_approved", "qty_recommended")],
    reject: () => [],
    mark_processing: () => [],
    prepare: (effect) => this.prepare(effect),
    receive: (effect) => this.receive(effect),
  };

  constructor(private readonly repos: Repos, private readonly config: WorkflowConfig) {
    this.clock = config.clock ?? systemClock;
  }

  static async load(repos: Repos, settings: Map<string, string>, t: Translate, clock?: Clock): Promise<Workflow> {
    const [transitions, statuses] = await Promise.all([repos.workflow.transitions(), repos.workflow.statuses()]);
    return new Workflow(repos, { transitions, statuses, settings, t, clock });
  }

  /** Transitions `user` may trigger on `request` right now (drives which buttons a page shows). */
  allowedActions(request: RequestRow, user: UserRow): TransitionRow[] {
    if (!mayRead(request, user)) return [];
    return this.config.transitions.filter((row) => row.from_status === request.status && row.role_code === user.role_code);
  }

  async apply(request: RequestRow | null, action: string, user: UserRow, payload: ActionPayload = {}): Promise<ActionResult> {
    if (!isAction(action)) throw new WorkflowError("wrong_status", action);
    const transition = this.resolve(request, action, user);
    if (transition.needs_note && !payload.note?.trim()) throw new WorkflowError("note_required");
    if (!request || action === SUBMIT) return this.submit(transition, user, payload);
    const items = await this.repos.requests.items(request.id);
    const statements = [
      ...this.effects[action]({ request, items, payload }),
      this.repos.requests.prepareStatus(request.id, request.status, transition.to_status),
      ...this.record(request.ref_no, transition, user, payload, "audit.status"),
    ];
    const results = await this.repos.requests.batch(statements);
    if (results[statements.length - 3].meta.changes !== 1) throw new WorkflowError("stale");
    return { refNo: request.ref_no, status: transition.to_status };
  }

  private resolve(request: RequestRow | null, action: WorkflowAction, user: UserRow): TransitionRow {
    const from = request?.status ?? null;
    const candidates = this.config.transitions.filter((row) => row.action === action && row.from_status === from);
    if (!candidates.length) throw new WorkflowError("wrong_status", action);
    const transition = candidates.find((row) => row.role_code === user.role_code);
    if (!transition || (request && !mayRead(request, user))) throw new WorkflowError("wrong_role", action);
    return transition;
  }

  /** Receipt stored on a `receive` event: the named receiver, else the acting user confirming digitally. */
  private receipt(transition: TransitionRow, user: UserRow, payload: ActionPayload): Receipt | undefined {
    if (transition.action !== RECEIVE) return undefined;
    const name = payload.receipt?.name.trim();
    return name && payload.receipt ? { ...payload.receipt, name, title: payload.receipt.title.trim() } : { name: user.name, title: user.title, via: "digital" };
  }

  /** The event + audit rows every transition writes. */
  private record(refNo: string, transition: TransitionRow, user: UserRow, payload: ActionPayload, auditKey: string): D1PreparedStatement[] {
    const at = toMytIso(this.clock());
    const status = this.config.statuses.find((row) => row.code === transition.to_status)?.label ?? transition.to_status;
    const event = { refNo, from: transition.from_status, to: transition.to_status, action: transition.action, actorId: user.id, note: payload.note?.trim() ?? "", at };
    return [
      this.repos.requests.prepareEvent({ ...event, receipt: this.receipt(transition, user, payload) }),
      this.repos.audit.prepareLog(at, user.id, this.config.t(auditKey, { ref: refNo, status })),
    ];
  }

  private async submit(transition: TransitionRow, user: UserRow, payload: ActionPayload): Promise<ActionResult> {
    const purpose = payload.purpose?.trim() ?? "";
    if (!purpose) throw new WorkflowError("purpose_required");
    if (!(await this.repos.requests.cartCount(user.id))) throw new WorkflowError("empty_cart");
    const now = this.clock();
    const refNo = nextRef(this.config.settings.get("ref_format") ?? "{tahun}/{bil:3}", mytYear(now), await this.repos.requests.refNos());
    await this.repos.requests.batch([
      this.repos.requests.prepareInsert({ refNo, applicantId: user.id, departmentId: user.department_id, purpose, status: transition.to_status, createdAt: toMytIso(now) }),
      this.repos.requests.prepareItemsFromCart(refNo, user.id),
      ...this.record(refNo, transition, user, payload, "audit.submit"),
      this.repos.requests.prepareClearCart(user.id),
    ]);
    return { refNo, status: transition.to_status };
  }

  /** Quantity typed by an officer for one line: a whole number from 0 up to `ceiling`; defaults to the ceiling. */
  private quantity(item: RequestItemRow, payload: ActionPayload, ceiling: number): number {
    const quantity = payload.quantities?.[item.id] ?? ceiling;
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > ceiling) throw new WorkflowError("invalid_quantity", item.code);
    return quantity;
  }

  private review({ items, payload }: Effect): D1PreparedStatement[] {
    return items.map((item) =>
      this.repos.requests.prepareItemQty(item.id, "qty_recommended", this.quantity(item, payload, item.qty_requested), payload.remarks?.[item.id]));
  }

  private prepare({ request, items, payload }: Effect): D1PreparedStatement[] {
    const token = (this.config.settings.get("qr_format") ?? "{ref}").replaceAll("{ref}", request.ref_no.replaceAll("/", "-"));
    return [
      ...items.map((item) => this.repos.requests.prepareItemQty(item.id, "qty_issued", this.quantity(item, payload, item.qty_approved ?? 0))),
      this.repos.requests.prepareQrToken(request.id, token),
    ];
  }

  private receive({ request, items }: Effect): D1PreparedStatement[] {
    const short = items.find((item) => item.balance < (item.qty_issued ?? 0));
    if (short) throw new WorkflowError("insufficient_stock", short.code);
    return [
      this.repos.requests.prepareCopyQty(request.id, "qty_received", "qty_issued"),
      ...items.filter((item) => item.qty_issued).map((item) => this.repos.stock.prepareDeduct(item.stock_item_id, item.qty_issued ?? 0)),
    ];
  }
}
