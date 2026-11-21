import { BaseRepository, assignments } from "../db";
import { PAGE_SIZE, type Paged, pageWindow } from "../paging";
import type { StockItemRow } from "../types";

const SELECT = "SELECT s.*, c.name AS category_name FROM stock_items s LEFT JOIN categories c ON c.id = s.category_id";
const EDITABLE = ["code", "name", "category_id", "unit", "colour", "spec", "unit_price_sen", "balance", "min_level", "warn_level", "image_key", "active", "sort"] as const;

export interface StockFilter { search?: string; categoryId?: number; includeInactive?: boolean }
export type StockInput = Pick<StockItemRow, "code" | "name" | "category_id" | "unit" | "balance"> & Partial<StockItemRow>;

export class StockRepo extends BaseRepository {
  private static where(filter: StockFilter): { clause: string; params: unknown[] } {
    const where: string[] = [];
    const params: unknown[] = [];
    if (!filter.includeInactive) where.push("s.active = 1");
    if (filter.categoryId) { where.push("s.category_id = ?"); params.push(filter.categoryId); }
    if (filter.search) { where.push("(s.name LIKE ? OR s.code LIKE ?)"); params.push(`%${filter.search}%`, `%${filter.search}%`); }
    return { clause: where.length ? ` WHERE ${where.join(" AND ")}` : "", params };
  }

  list(filter: StockFilter = {}): Promise<StockItemRow[]> {
    const { clause, params } = StockRepo.where(filter);
    return this.all<StockItemRow>(`${SELECT}${clause} ORDER BY s.sort, s.code`, ...params);
  }

  /** One page of `list`, counted first so the page is clamped. */
  async listPage(filter: StockFilter, page: number): Promise<Paged<StockItemRow>> {
    const { clause, params } = StockRepo.where(filter);
    const counted = await this.first<{ n: number }>(`SELECT COUNT(*) AS n FROM stock_items s${clause}`, ...params);
    const total = counted?.n ?? 0;
    const window = pageWindow(total, page);
    const rows = await this.all<StockItemRow>(`${SELECT}${clause} ORDER BY s.sort, s.code LIMIT ? OFFSET ?`, ...params, PAGE_SIZE, window.offset);
    return { rows, page: window.page, pages: window.pages, total };
  }

  find(id: number): Promise<StockItemRow | null> {
    return this.first<StockItemRow>(`${SELECT} WHERE s.id = ?`, id);
  }

  findByCode(code: string): Promise<StockItemRow | null> {
    return this.first<StockItemRow>(`${SELECT} WHERE s.code = ?`, code);
  }

  /** Next free code following the highest existing numeric suffix, e.g. STK-018 -> STK-019. */
  async nextCode(prefix = "STK-", width = 3): Promise<string> {
    const rows = await this.all<{ code: string }>("SELECT code FROM stock_items WHERE code LIKE ?", `${prefix}%`);
    const highest = rows.reduce((max, row) => Math.max(max, Number(row.code.slice(prefix.length)) || 0), 0);
    return `${prefix}${String(highest + 1).padStart(width, "0")}`;
  }

  async create(input: StockInput): Promise<void> {
    const row = { colour: "", spec: "", unit_price_sen: null, min_level: 0, warn_level: 0, image_key: null, active: 1, sort: 999, ...input };
    await this.run(
      "INSERT INTO stock_items (code, name, category_id, unit, colour, spec, unit_price_sen, balance, min_level, warn_level, image_key, active, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      row.code, row.name, row.category_id, row.unit, row.colour, row.spec, row.unit_price_sen, row.balance, row.min_level, row.warn_level, row.image_key, row.active, row.sort);
  }

  async update(id: number, values: Partial<StockItemRow>): Promise<void> {
    const set = assignments(values, EDITABLE);
    if (set.sql) await this.run(`UPDATE stock_items SET ${set.sql} WHERE id = ?`, ...set.params, id);
  }

  async setBalance(id: number, balance: number): Promise<void> {
    await this.run("UPDATE stock_items SET balance = ? WHERE id = ?", balance, id);
  }

  /** The CHECK (balance >= 0) constraint aborts the whole batch if stock ran out meanwhile. */
  prepareDeduct(id: number, quantity: number): D1PreparedStatement {
    return this.stmt("UPDATE stock_items SET balance = balance - ? WHERE id = ?", quantity, id);
  }
}
