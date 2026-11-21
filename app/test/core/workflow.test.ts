import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { WorkflowError } from "../../src/core/workflow";
import { type World, forceStatus, freshWorld, requestByRef, seed, userByKey } from "./helpers";

const REF = "GOCART/MPS/2026/003"; // applicant a_siti_sarah: STK-002 x10 (balance 12), STK-013 x4 (balance 60)
const ACTOR_BY_ROLE: Record<string, string> = { pemohon: "a_siti_sarah", stor: "a_stor", pelulus: "a_pelulus", admin: "a_admin" };

let world: World;
beforeEach(async () => { world = await freshWorld(); });

async function balanceOf(code: string): Promise<number> {
  return (await world.repos.stock.findByCode(code))!.balance;
}

async function expectRefused(run: Promise<unknown>, code: string): Promise<void> {
  const error = await run.then(() => null, (thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(WorkflowError);
  expect((error as WorkflowError).code).toBe(code);
}

describe("every seeded transition", () => {
  for (const transition of seed.transitions) {
    it(`${transition.from_status ?? "(baharu)"} --${transition.action}/${transition.role_code}--> ${transition.to_status}`, async () => {
      const actor = await userByKey(world, ACTOR_BY_ROLE[transition.role_code]);
      if (transition.from_status === null) {
        await world.repos.requests.setCartItem(actor.id, 1, 2);
        const result = await world.workflow.apply(null, transition.action, actor, { purpose: "Ujian unit" });
        expect(result.status).toBe(transition.to_status);
        return;
      }
      await forceStatus(REF, transition.from_status);
      const request = await requestByRef(world, REF);
      expect(world.workflow.allowedActions(request, actor).map((allowed) => allowed.action)).toContain(transition.action);
      const result = await world.workflow.apply(request, transition.action, actor, { note: "Catatan ujian" });
      expect(result).toEqual({ refNo: REF, status: transition.to_status });
      expect((await requestByRef(world, REF)).status).toBe(transition.to_status);
      const events = await world.repos.requests.events(request.id);
      expect(events.at(-1)).toMatchObject({ from_status: transition.from_status, to_status: transition.to_status, action: transition.action, actor_id: actor.id });
    });
  }
});

describe("refusals", () => {
  it("refuses the wrong role and leaves the request untouched", async () => {
    const request = await requestByRef(world, REF);
    await expectRefused(world.workflow.apply(request, "review", await userByKey(world, "a_pelulus")), "wrong_role");
    expect((await requestByRef(world, REF)).status).toBe("menunggu_semakan_stor");
    expect(await world.repos.requests.events(request.id)).toHaveLength(1);
  });

  it("refuses an action that does not exist from the current status", async () => {
    const request = await requestByRef(world, REF);
    await expectRefused(world.workflow.apply(request, "approve", await userByKey(world, "a_pelulus")), "wrong_status");
    await expectRefused(world.workflow.apply(request, "receive", await userByKey(world, "a_stor")), "wrong_status");
  });

  it("refuses a pemohon acting on someone else's request", async () => {
    await forceStatus(REF, "sedia_diambil");
    const request = await requestByRef(world, REF);
    const stranger = await userByKey(world, "a_pemohon");
    expect(world.workflow.allowedActions(request, stranger)).toEqual([]);
    await expectRefused(world.workflow.apply(request, "receive", stranger), "wrong_role");
  });

  it("refuses a reject without a note when the transition needs one", async () => {
    const request = await requestByRef(world, REF);
    await expectRefused(world.workflow.apply(request, "reject", await userByKey(world, "a_stor"), { note: "  " }), "note_required");
  });

  it("refuses submit with an empty cart or without a purpose", async () => {
    const actor = await userByKey(world, "a_pemohon");
    await expectRefused(world.workflow.apply(null, "submit", actor, { purpose: "Ada tujuan" }), "empty_cart");
    await world.repos.requests.setCartItem(actor.id, 1, 1);
    await expectRefused(world.workflow.apply(null, "submit", actor, { purpose: "" }), "purpose_required");
  });

  it("refuses a recommended quantity above the requested one", async () => {
    const request = await requestByRef(world, REF);
    const [first] = await world.repos.requests.items(request.id);
    await expectRefused(world.workflow.apply(request, "review", await userByKey(world, "a_stor"), { quantities: { [first.id]: 11 } }), "invalid_quantity");
  });
});

describe("side effects", () => {
  it("submit creates the request from the cart with the next reference number and empties the cart", async () => {
    const actor = await userByKey(world, "b_pemohon");
    await world.repos.requests.setCartItem(actor.id, 1, 3);
    await world.repos.requests.setCartItem(actor.id, 6, 2);
    const result = await world.workflow.apply(null, "submit", actor, { purpose: "Bekalan mesyuarat" });
    expect(result.refNo).toBe("GOCART/MPS/2026/007");
    const request = await requestByRef(world, result.refNo);
    expect(request).toMatchObject({ applicant_id: actor.id, department_id: actor.department_id, purpose: "Bekalan mesyuarat", created_at: "2026-11-15T10:00:00+08:00" });
    expect((await world.repos.requests.items(request.id)).map((item) => [item.code, item.qty_requested])).toEqual([["STK-001", 3], ["STK-006", 2]]);
    expect(await world.repos.requests.cart(actor.id)).toEqual([]);
    expect((await world.repos.audit.recent(1))[0].action).toContain(result.refNo);
  });

  it("review stores adjusted quantities, approve copies them, prepare issues them and creates the QR token", async () => {
    const stor = await userByKey(world, "a_stor");
    let request = await requestByRef(world, REF);
    const [first, second] = await world.repos.requests.items(request.id);
    await world.workflow.apply(request, "review", stor, { quantities: { [first.id]: 6 }, remarks: { [first.id]: "Kuota bulanan" } });
    request = await requestByRef(world, REF);
    await world.workflow.apply(request, "approve", await userByKey(world, "a_pelulus"));
    request = await requestByRef(world, REF);
    await world.workflow.apply(request, "prepare", stor);
    const items = await world.repos.requests.items(request.id);
    expect(items.map((item) => [item.qty_recommended, item.qty_approved, item.qty_issued])).toEqual([[6, 6, 6], [second.qty_requested, 4, 4]]);
    expect(items[0].remark).toBe("Kuota bulanan");
    expect((await requestByRef(world, REF)).qr_token).toBe("QR-GOCART-MPS-2026-003-MPS");
  });

  it("receive records quantities and deducts the stock balance", async () => {
    await forceStatus(REF, "sedia_diambil");
    await world.workflow.apply(await requestByRef(world, REF), "receive", await userByKey(world, "a_stor"));
    expect(await balanceOf("STK-002")).toBe(2);
    expect(await balanceOf("STK-013")).toBe(56);
    const items = await world.repos.requests.items((await requestByRef(world, REF)).id);
    expect(items.map((item) => item.qty_received)).toEqual([10, 4]);
  });

  it("receive is refused when the balance is insufficient, and nothing changes", async () => {
    await forceStatus(REF, "sedia_diambil");
    await env.DB.prepare("UPDATE stock_items SET balance = 9 WHERE code = 'STK-002'").run();
    await expectRefused(world.workflow.apply(await requestByRef(world, REF), "receive", await userByKey(world, "a_stor")), "insufficient_stock");
    expect(await balanceOf("STK-002")).toBe(9);
    expect(await balanceOf("STK-013")).toBe(60);
    expect((await requestByRef(world, REF)).status).toBe("sedia_diambil");
  });
});
