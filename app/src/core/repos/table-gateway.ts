import { BaseRepository } from "../db";

/** Tables the admin generic editor may touch, with their primary-key column. */
export const EDITABLE_TABLES = {
  settings: "key", ui_text: "key", theme_tokens: "name", departments: "id", roles: "code", nav_items: "id", users: "id",
  categories: "id", stock_items: "id", statuses: "code", workflow_steps: "no", transitions: "id", kpis: "code", stage_baselines: "stage",
} as const;

export type EditableTable = keyof typeof EDITABLE_TABLES;
type Values = Record<string, string | number | null>;

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function columnsOf(values: Values): string[] {
  const columns = Object.keys(values);
  for (const column of columns) if (!IDENTIFIER.test(column)) throw new Error(`invalid column name: ${column}`);
  return columns;
}

/** Generic row access for the admin table editor; table and column names never come from user input unchecked. */
export class TableGateway extends BaseRepository {
  private key(table: EditableTable): string {
    const key = EDITABLE_TABLES[table];
    if (!key) throw new Error(`table is not editable: ${table}`);
    return key;
  }

  rows<T>(table: EditableTable, orderBy?: string): Promise<T[]> {
    const order = orderBy && IDENTIFIER.test(orderBy) ? orderBy : this.key(table);
    return this.all<T>(`SELECT * FROM ${table} ORDER BY ${order}`);
  }

  row<T>(table: EditableTable, id: string | number): Promise<T | null> {
    return this.first<T>(`SELECT * FROM ${table} WHERE ${this.key(table)} = ?`, id);
  }

  async insert(table: EditableTable, values: Values): Promise<void> {
    this.key(table);
    const columns = columnsOf(values);
    await this.run(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`, ...columns.map((c) => values[c]));
  }

  async update(table: EditableTable, id: string | number, values: Values): Promise<void> {
    const columns = columnsOf(values);
    if (!columns.length) return;
    await this.run(`UPDATE ${table} SET ${columns.map((c) => `${c} = ?`).join(", ")} WHERE ${this.key(table)} = ?`, ...columns.map((c) => values[c]), id);
  }

  async remove(table: EditableTable, id: string | number): Promise<void> {
    await this.run(`DELETE FROM ${table} WHERE ${this.key(table)} = ?`, id);
  }
}
