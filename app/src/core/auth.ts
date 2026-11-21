import { randomToken, sha256Hex, verifyPassword } from "./password";
import type { UserRepo } from "./repos/user-repo";
import { type Clock, systemClock, toMytIso } from "./time";
import type { UserRow } from "./types";

export type LoginFailure = "invalid" | "locked" | "demo_off";
export type LoginResult = { ok: true; token: string; user: UserRow; maxAgeSeconds: number } | { ok: false; reason: LoginFailure };

const DEFAULTS = { session_hours: 12, lockout_attempts: 5, lockout_minutes: 15 };

/** Password + demo login, hashed session tokens and lockout. Cookie handling lives in middleware.ts. */
export class Auth {
  constructor(private readonly users: UserRepo, private readonly settings: Map<string, string>, private readonly clock: Clock = systemClock) {}

  get demoMode(): boolean {
    return this.settings.get("demo_mode") === "true";
  }

  private number(key: keyof typeof DEFAULTS): number {
    const value = Number(this.settings.get(key));
    return Number.isFinite(value) && value > 0 ? value : DEFAULTS[key];
  }

  private after(minutes: number): string {
    return toMytIso(new Date(this.clock().getTime() + minutes * 60_000));
  }

  async login(staffNo: string, password: string): Promise<LoginResult> {
    const user = staffNo ? await this.users.findByStaffNo(staffNo.trim()) : null;
    if (!user || !user.active) return { ok: false, reason: "invalid" };
    if (user.locked_until && user.locked_until > toMytIso(this.clock())) return { ok: false, reason: "locked" };
    if (!(await verifyPassword(password, user.pw_hash))) return this.fail(user);
    await this.users.clearFailures(user.id);
    return this.open(user);
  }

  /** One-click login for seeded demo users; refused unless setting demo_mode is on. */
  async demoLogin(userId: number): Promise<LoginResult> {
    if (!this.demoMode) return { ok: false, reason: "demo_off" };
    const user = await this.users.find(userId);
    if (!user || !user.active || !user.demo) return { ok: false, reason: "invalid" };
    return this.open(user);
  }

  private async fail(user: UserRow): Promise<LoginResult> {
    const failures = user.failed_logins + 1;
    const locked = failures >= this.number("lockout_attempts");
    await this.users.recordFailure(user.id, locked ? 0 : failures, locked ? this.after(this.number("lockout_minutes")) : null);
    return { ok: false, reason: locked ? "locked" : "invalid" };
  }

  private async open(user: UserRow): Promise<LoginResult> {
    const token = randomToken();
    const minutes = this.number("session_hours") * 60;
    await this.users.purgeExpiredSessions(toMytIso(this.clock()));
    await this.users.createSession(await sha256Hex(token), user.id, this.after(minutes));
    return { ok: true, token, user, maxAgeSeconds: minutes * 60 };
  }

  async resolve(token: string | undefined): Promise<UserRow | null> {
    if (!token) return null;
    return this.users.findBySession(await sha256Hex(token), toMytIso(this.clock()));
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.users.deleteSession(await sha256Hex(token));
  }
}
