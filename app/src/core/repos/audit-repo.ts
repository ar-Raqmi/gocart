import { BaseRepository } from "../db";
import type { AuditRow } from "../types";

export class AuditRepo extends BaseRepository {
  prepareLog(at: string, actorId: number | null, action: string, detail = ""): D1PreparedStatement {
    return this.stmt("INSERT INTO audit_log (at, actor_id, action, detail) VALUES (?, ?, ?, ?)", at, actorId, action, detail);
  }

  async log(at: string, actorId: number | null, action: string, detail = ""): Promise<void> {
    await this.prepareLog(at, actorId, action, detail).run();
  }

  recent(limit = 100): Promise<AuditRow[]> {
    return this.all<AuditRow>(
      "SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.at DESC, a.id DESC LIMIT ?", limit);
  }
}
