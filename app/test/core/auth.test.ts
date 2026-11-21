import { beforeEach, describe, expect, it } from "vitest";
import { Auth } from "../../src/core/auth";
import { hashPassword, verifyPassword } from "../../src/core/password";
import { NOW, type World, freshWorld, userByKey } from "./helpers";

const STAFF_NO = "MPS-10482";
const PASSWORD = "kata-laluan-ujian";

let world: World;
let now: Date;
let auth: Auth;

beforeEach(async () => {
  world = await freshWorld();
  now = NOW;
  auth = new Auth(world.repos.users, world.settings, () => now);
  await world.repos.users.setPassword((await userByKey(world, "a_pemohon")).id, await hashPassword(PASSWORD));
});

describe("Auth", () => {
  it("stores PBKDF2-SHA256 hashes with 100,000 iterations and a per-user salt", async () => {
    const [first, second] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);
    expect(first).toMatch(/^pbkdf2\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword(PASSWORD, first)).toBe(true);
    expect(await verifyPassword(`${PASSWORD}x`, first)).toBe(false);
    expect(await verifyPassword(PASSWORD, null)).toBe(false);
  });

  it("opens a session whose token is only stored hashed, and closes it on logout", async () => {
    const result = await auth.login(STAFF_NO, PASSWORD);
    if (!result.ok) throw new Error(result.reason);
    expect((await auth.resolve(result.token))?.staff_no).toBe(STAFF_NO);
    expect(await world.repos.users.findBySession(result.token, "2000-01-01T00:00:00+08:00")).toBeNull();
    await auth.logout(result.token);
    expect(await auth.resolve(result.token)).toBeNull();
  });

  it("expires sessions after setting session_hours", async () => {
    const result = await auth.login(STAFF_NO, PASSWORD);
    if (!result.ok) throw new Error(result.reason);
    now = new Date(NOW.getTime() + 13 * 3_600_000);
    expect(await auth.resolve(result.token)).toBeNull();
  });

  it("locks the account after 5 failures, even for the right password, until the lock expires", async () => {
    for (let attempt = 1; attempt <= 4; attempt += 1) expect(await auth.login(STAFF_NO, "salah")).toEqual({ ok: false, reason: "invalid" });
    expect(await auth.login(STAFF_NO, "salah")).toEqual({ ok: false, reason: "locked" });
    expect(await auth.login(STAFF_NO, PASSWORD)).toEqual({ ok: false, reason: "locked" });
    now = new Date(NOW.getTime() + 16 * 60_000);
    expect((await auth.login(STAFF_NO, PASSWORD)).ok).toBe(true);
  });

  it("gives the same answer for an unknown user and a user without a password", async () => {
    expect(await auth.login("MPS-TIADA", PASSWORD)).toEqual({ ok: false, reason: "invalid" });
    expect(await auth.login("MPS-08831", "")).toEqual({ ok: false, reason: "invalid" });
  });

  it("allows demo login only for demo users and only while demo_mode is on", async () => {
    const demo = await userByKey(world, "a_stor");
    expect((await auth.demoLogin(demo.id)).ok).toBe(true);
    await world.repos.users.update(demo.id, { demo: 0 });
    expect(await auth.demoLogin(demo.id)).toEqual({ ok: false, reason: "invalid" });
    const off = new Auth(world.repos.users, new Map([...world.settings, ["demo_mode", "false"]]), () => now);
    expect(await off.demoLogin((await userByKey(world, "a_pelulus")).id)).toEqual({ ok: false, reason: "demo_off" });
  });
});
