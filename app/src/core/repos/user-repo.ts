import { BaseRepository, assignments } from "../db";
import type { UserRow } from "../types";

const SELECT = "SELECT u.*, d.name AS department_name FROM users u LEFT JOIN departments d ON d.id = u.department_id";
const EDITABLE = ["staff_no", "name", "title", "department_id", "role_code", "active", "demo"] as const;

export type UserInput = Pick<UserRow, "staff_no" | "name" | "title" | "department_id" | "role_code"> & { demo?: number };

export class UserRepo extends BaseRepository {
  find(id: number): Promise<UserRow | null> {
    return this.first<UserRow>(`${SELECT} WHERE u.id = ?`, id);
  }

  findByStaffNo(staffNo: string): Promise<UserRow | null> {
    return this.first<UserRow>(`${SELECT} WHERE u.staff_no = ? COLLATE NOCASE`, staffNo);
  }

  list(): Promise<UserRow[]> {
    return this.all<UserRow>(`${SELECT} ORDER BY u.id`);
  }

  demoUsers(): Promise<UserRow[]> {
    return this.all<UserRow>(`${SELECT} JOIN roles r ON r.code = u.role_code WHERE u.demo = 1 AND u.active = 1 ORDER BY r.sort, u.id`);
  }

  async create(input: UserInput): Promise<void> {
    await this.run("INSERT INTO users (staff_no, name, title, department_id, role_code, active, demo) VALUES (?, ?, ?, ?, ?, 1, ?)",
      input.staff_no, input.name, input.title, input.department_id, input.role_code, input.demo ?? 0);
  }

  async update(id: number, values: Partial<UserRow>): Promise<void> {
    const set = assignments(values, EDITABLE);
    if (set.sql) await this.run(`UPDATE users SET ${set.sql} WHERE id = ?`, ...set.params, id);
  }

  async setPassword(id: number, hash: string): Promise<void> {
    await this.run("UPDATE users SET pw_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?", hash, id);
  }

  async recordFailure(id: number, failures: number, lockedUntil: string | null): Promise<void> {
    await this.run("UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?", failures, lockedUntil, id);
  }

  async clearFailures(id: number): Promise<void> {
    await this.run("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", id);
  }

  async createSession(tokenHash: string, userId: number, expiresAt: string): Promise<void> {
    await this.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", tokenHash, userId, expiresAt);
  }

  findBySession(tokenHash: string, now: string): Promise<UserRow | null> {
    return this.first<UserRow>(
      `${SELECT} JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`, tokenHash, now);
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.run("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
  }

  async purgeExpiredSessions(now: string): Promise<void> {
    await this.run("DELETE FROM sessions WHERE expires_at <= ?", now);
  }
}
