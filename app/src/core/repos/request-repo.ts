import { BaseRepository } from "../db";
import { PAGE_SIZE, type Paged, pageWindow } from "../paging";
import type { CartLineRow, RequestEventRow, RequestItemRow, RequestRow } from "../types";

const SELECT = `SELECT r.*, u.name AS applicant_name, u.title AS applicant_title, u.staff_no AS applicant_staff_no, d.name AS department_name,
  (SELECT COUNT(*) FROM request_items i WHERE i.request_id = r.id) AS item_count
  FROM requests r JOIN users u ON u.id = r.applicant_id LEFT JOIN departments d ON d.id = r.department_id`;
const ITEMS = `SELECT i.*, s.code, s.name, s.unit, s.balance, s.image_key FROM request_items i JOIN stock_items s ON s.id = i.stock_item_id`;
const EVENTS = `SELECT e.*, u.name AS actor_name, u.title AS actor_title FROM request_events e LEFT JOIN users u ON u.id = e.actor_id`;
const CART = `SELECT c.*, s.code, s.name, s.unit, s.image_key FROM carts c JOIN stock_items s ON s.id = c.stock_item_id`;

/** `statuses` undefined = any status; an empty list = no request at all (a role with nothing to act on sees nothing). */
/** `actedByRole`: only requests in whose history a user of `role` performed one of `actions`. */
export interface RequestFilter { applicantId?: number; departmentId?: number; statuses?: string[]; search?: string; actedByRole?: { role: string; actions: string[] } }
export interface Receipt { name: string; title: string; via: "qr" | "digital" }
export interface NewRequest { refNo: string; applicantId: number; departmentId: number | null; purpose: string; status: string; createdAt: string }
export interface NewEvent { refNo: string; from: string | null; to: string; action: string; actorId: number; note: string; at: string; receipt?: Receipt }

/** `?, ?, ?` for an IN list; an empty list yields `NULL`, which matches no row. */
function marks(values: unknown[]): string {
  return values.length ? values.map(() => "?").join(", ") : "NULL";
}

function groupByRequest<T extends { request_id: number }>(rows: T[]): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const row of rows) groups.set(row.request_id, [...(groups.get(row.request_id) ?? []), row]);
  return groups;
}

export class RequestRepo extends BaseRepository {
  private static where(filter: RequestFilter): { clause: string; params: unknown[] } {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.applicantId) { where.push("r.applicant_id = ?"); params.push(filter.applicantId); }
    if (filter.departmentId) { where.push("r.department_id = ?"); params.push(filter.departmentId); }
    if (filter.statuses) { where.push(`r.status IN (${marks(filter.statuses)})`); params.push(...filter.statuses); }
    if (filter.actedByRole) {
      const { role, actions } = filter.actedByRole;
      where.push(`EXISTS (SELECT 1 FROM request_events e JOIN users ua ON ua.id = e.actor_id WHERE e.request_id = r.id AND ua.role_code = ? AND e.action IN (${marks(actions)}))`);
      params.push(role, ...actions);
    }
    if (filter.search) { where.push("(r.ref_no LIKE ? OR r.purpose LIKE ? OR u.name LIKE ?)"); params.push(...Array(3).fill(`%${filter.search}%`)); }
    return { clause: where.length ? ` WHERE ${where.join(" AND ")}` : "", params };
  }

  list(filter: RequestFilter = {}): Promise<RequestRow[]> {
    const { clause, params } = RequestRepo.where(filter);
    return this.all<RequestRow>(`${SELECT}${clause} ORDER BY r.created_at DESC, r.id DESC`, ...params);
  }

  /** One page of `list`: a COUNT first so the page is clamped, then only that page's rows are read. */
  async listPage(filter: RequestFilter, page: number): Promise<Paged<RequestRow>> {
    const { clause, params } = RequestRepo.where(filter);
    const counted = await this.first<{ n: number }>(`SELECT COUNT(*) AS n FROM requests r JOIN users u ON u.id = r.applicant_id${clause}`, ...params);
    const total = counted?.n ?? 0;
    const window = pageWindow(total, page);
    const rows = await this.all<RequestRow>(`${SELECT}${clause} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`, ...params, PAGE_SIZE, window.offset);
    return { rows, page: window.page, pages: window.pages, total };
  }

  find(id: number): Promise<RequestRow | null> {
    return this.first<RequestRow>(`${SELECT} WHERE r.id = ?`, id);
  }

  findByRef(refNo: string): Promise<RequestRow | null> {
    return this.first<RequestRow>(`${SELECT} WHERE r.ref_no = ?`, refNo);
  }

  findByQrToken(token: string): Promise<RequestRow | null> {
    return this.first<RequestRow>(`${SELECT} WHERE r.qr_token = ?`, token);
  }

  items(requestId: number): Promise<RequestItemRow[]> {
    return this.all<RequestItemRow>(`${ITEMS} WHERE i.request_id = ? ORDER BY i.id`, requestId);
  }

  events(requestId: number): Promise<RequestEventRow[]> {
    return this.all<RequestEventRow>(`${EVENTS} WHERE e.request_id = ? ORDER BY e.at, e.id`, requestId);
  }

  /** Lines of many requests in one query, keyed by request id (a list page must not query per row). */
  async itemsOf(requestIds: number[]): Promise<Map<number, RequestItemRow[]>> {
    return groupByRequest(await this.all<RequestItemRow>(`${ITEMS} WHERE i.request_id IN (${marks(requestIds)}) ORDER BY i.id`, ...requestIds));
  }

  /** Events of many requests in one query, keyed by request id, oldest first. */
  async eventsOf(requestIds: number[]): Promise<Map<number, RequestEventRow[]>> {
    return groupByRequest(await this.all<RequestEventRow>(`${EVENTS} WHERE e.request_id IN (${marks(requestIds)}) ORDER BY e.at, e.id`, ...requestIds));
  }

  async refNos(): Promise<string[]> {
    return (await this.all<{ ref_no: string }>("SELECT ref_no FROM requests")).map((row) => row.ref_no);
  }

  async countByStatus(): Promise<Map<string, number>> {
    const rows = await this.all<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM requests GROUP BY status");
    return new Map(rows.map((row) => [row.status, row.n]));
  }

  cart(userId: number): Promise<CartLineRow[]> {
    return this.all<CartLineRow>(`${CART} WHERE c.user_id = ? ORDER BY s.code`, userId);
  }

  async cartCount(userId: number): Promise<number> {
    return (await this.first<{ n: number }>("SELECT COUNT(*) AS n FROM carts WHERE user_id = ?", userId))?.n ?? 0;
  }

  /** Total units in the cart: what the masthead badge shows. */
  async cartUnits(userId: number): Promise<number> {
    return (await this.first<{ n: number }>("SELECT COALESCE(SUM(qty), 0) AS n FROM carts WHERE user_id = ?", userId))?.n ?? 0;
  }

  /** qty <= 0 removes the line. */
  async setCartItem(userId: number, stockItemId: number, qty: number): Promise<void> {
    if (qty <= 0) {
      await this.run("DELETE FROM carts WHERE user_id = ? AND stock_item_id = ?", userId, stockItemId);
      return;
    }
    await this.run(
      "INSERT INTO carts (user_id, stock_item_id, qty) VALUES (?, ?, ?) ON CONFLICT (user_id, stock_item_id) DO UPDATE SET qty = excluded.qty",
      userId, stockItemId, qty);
  }

  async clearCart(userId: number): Promise<void> {
    await this.prepareClearCart(userId).run();
  }

  prepareClearCart(userId: number): D1PreparedStatement {
    return this.stmt("DELETE FROM carts WHERE user_id = ?", userId);
  }

  prepareInsert(request: NewRequest): D1PreparedStatement {
    return this.stmt("INSERT INTO requests (ref_no, applicant_id, department_id, purpose, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      request.refNo, request.applicantId, request.departmentId, request.purpose, request.status, request.createdAt);
  }

  /** Copies the applicant's cart into request_items of the request just inserted in the same batch. */
  prepareItemsFromCart(refNo: string, userId: number): D1PreparedStatement {
    return this.stmt(
      "INSERT INTO request_items (request_id, stock_item_id, qty_requested) SELECT r.id, c.stock_item_id, c.qty FROM carts c JOIN requests r ON r.ref_no = ? WHERE c.user_id = ?",
      refNo, userId);
  }

  prepareEvent(event: NewEvent): D1PreparedStatement {
    const { receipt } = event;
    return this.stmt(
      `INSERT INTO request_events (request_id, from_status, to_status, action, actor_id, note, at, receiver_name, receiver_title, received_via)
       SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM requests WHERE ref_no = ?`,
      event.from, event.to, event.action, event.actorId, event.note, event.at, receipt?.name ?? "", receipt?.title ?? "", receipt?.via ?? "", event.refNo);
  }

  /** Guarded on the current status so a stale form cannot move a request twice. */
  prepareStatus(id: number, from: string, to: string): D1PreparedStatement {
    return this.stmt("UPDATE requests SET status = ? WHERE id = ? AND status = ?", to, id, from);
  }

  prepareQrToken(id: number, token: string): D1PreparedStatement {
    return this.stmt("UPDATE requests SET qr_token = ? WHERE id = ?", token, id);
  }

  prepareItemQty(itemId: number, column: "qty_recommended" | "qty_issued", qty: number, remark?: string): D1PreparedStatement {
    if (remark === undefined) return this.stmt(`UPDATE request_items SET ${column} = ? WHERE id = ?`, qty, itemId);
    return this.stmt(`UPDATE request_items SET ${column} = ?, remark = ? WHERE id = ?`, qty, remark, itemId);
  }

  /** e.g. qty_approved = qty_recommended for every line of the request. */
  prepareCopyQty(requestId: number, target: "qty_approved" | "qty_received", source: "qty_recommended" | "qty_issued"): D1PreparedStatement {
    return this.stmt(`UPDATE request_items SET ${target} = ${source} WHERE request_id = ?`, requestId);
  }
}
