/** Thin D1 helper every repository builds on; `stmt` is public so Workflow can batch across repositories. */
export class BaseRepository {
  constructor(protected readonly db: D1Database) {}

  stmt(sql: string, ...params: unknown[]): D1PreparedStatement {
    return this.db.prepare(sql).bind(...params);
  }

  protected async all<T>(sql: string, ...params: unknown[]): Promise<T[]> {
    return (await this.stmt(sql, ...params).all<T>()).results;
  }

  protected first<T>(sql: string, ...params: unknown[]): Promise<T | null> {
    return this.stmt(sql, ...params).first<T>();
  }

  protected async run(sql: string, ...params: unknown[]): Promise<number> {
    return (await this.stmt(sql, ...params).run()).meta.changes;
  }

  /** Runs statements as one transaction (D1 batch). */
  async batch(statements: D1PreparedStatement[]): Promise<D1Result[]> {
    return this.db.batch(statements);
  }
}

/** `col = ?, col2 = ?` for a partial update restricted to an allow-list of columns. */
export function assignments(values: Record<string, unknown>, allowed: readonly string[]): { sql: string; params: unknown[] } {
  const columns = Object.keys(values).filter((column) => allowed.includes(column));
  return { sql: columns.map((column) => `${column} = ?`).join(", "), params: columns.map((column) => values[column]) };
}
