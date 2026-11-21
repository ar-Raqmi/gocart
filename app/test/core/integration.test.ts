import { beforeEach, describe, expect, it } from "vitest";
import dokumen from "../../seed/copy/dokumen.json";
import { Copy } from "../../src/core/copy";
import { PAGE_SIZE } from "../../src/core/paging";
import { KewPs8Document } from "../../src/core/kewps8";
import { receiverOf } from "../../src/core/receipt";
import { WORKFLOW_ACTIONS, WorkflowError, mayRead } from "../../src/core/workflow";
import { KpiBoard } from "../../src/views/admin/kpi";
import { type World, forceStatus, freshWorld, requestByRef, seed, userByKey } from "./helpers";

const REF = "GOCART/MPS/2026/003"; // a_siti_sarah: STK-002 x10, STK-013 x4; waiting for Stor review
const t = new Copy(new Map(Object.entries(dokumen))).t;

let world: World;
beforeEach(async () => { world = await freshWorld(); });

async function kewps8(refNo: string): Promise<KewPs8Document> {
  const request = await requestByRef(world, refNo);
  const [items, events] = await Promise.all([world.repos.requests.items(request.id), world.repos.requests.events(request.id)]);
  return new KewPs8Document(request, items, events, world.settings, t);
}

describe("RequestRepo", () => {
  it("lists nothing for an empty status list, and everything when no status filter is given", async () => {
    expect(await world.repos.requests.list({ statuses: [] })).toEqual([]);
    expect(await world.repos.requests.list({ applicantId: 1, statuses: [] })).toEqual([]);
    expect(await world.repos.requests.list()).toHaveLength(seed.requests.length);
    expect(await world.repos.requests.list({ statuses: ["selesai"] })).toHaveLength(seed.requests.filter((row) => row.status === "selesai").length);
  });

  it("pages a list: never more than PAGE_SIZE rows, a clamped page, and a count of the whole", async () => {
    const all = await world.repos.requests.list();
    const first = await world.repos.requests.listPage({}, 1);
    expect(first.total).toBe(all.length);
    expect(first.rows.length).toBeLessThanOrEqual(PAGE_SIZE);
    expect(first.rows.map((row) => row.id)).toEqual(all.slice(0, PAGE_SIZE).map((row) => row.id));
    const beyond = await world.repos.requests.listPage({}, 999);
    expect(beyond.page).toBe(first.pages);
    expect(beyond.rows.map((row) => row.id)).toEqual(all.slice((first.pages - 1) * PAGE_SIZE).map((row) => row.id));
    const stock = await world.repos.stock.listPage({}, 1);
    expect(stock.rows.length).toBeLessThanOrEqual(PAGE_SIZE);
    expect(stock.total).toBe((await world.repos.stock.list()).length);
  });

  it("finds the requests a role has acted on through the event history", async () => {
    const byPelulus = await world.repos.requests.list({ actedByRole: { role: "pelulus", actions: ["approve", "reject"] } });
    const expected = seed.requests.filter((row) => row.events.some((event) => ["approve", "reject"].includes(event.action) && event.actor.endsWith("pelulus")));
    expect(byPelulus.map((row) => row.ref_no).sort()).toEqual(expected.map((row) => row.ref_no).sort());
    expect(await world.repos.requests.list({ actedByRole: { role: "pelulus", actions: [] } })).toEqual([]);
  });

  it("carries the line count on every row, and reads lines and events of many requests in one query each", async () => {
    const rows = await world.repos.requests.list();
    const bySeed = new Map(seed.requests.map((row) => [row.ref_no, row]));
    expect(rows.map((row) => row.item_count)).toEqual(rows.map((row) => bySeed.get(row.ref_no)!.items.length));
    const ids = rows.map((row) => row.id);
    const [items, events] = await Promise.all([world.repos.requests.itemsOf(ids), world.repos.requests.eventsOf(ids)]);
    for (const row of rows) {
      expect(items.get(row.id)).toEqual(await world.repos.requests.items(row.id));
      expect(events.get(row.id)).toEqual(await world.repos.requests.events(row.id));
    }
    expect((await world.repos.requests.itemsOf([])).size).toBe(0);
  });
});

describe("Workflow vocabulary and read rule", () => {
  it("exports the action codes every seeded transition uses, and refuses any other", async () => {
    expect(seed.transitions.every((row) => (WORKFLOW_ACTIONS as readonly string[]).includes(row.action))).toBe(true);
    const error = await world.workflow.apply(await requestByRef(world, REF), "archive", await userByKey(world, "a_stor")).then(() => null, (thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(WorkflowError);
    expect((error as WorkflowError).code).toBe("wrong_status");
  });

  it("lets officers read every request and an applicant only their own", async () => {
    const request = await requestByRef(world, REF);
    expect(mayRead(request, await userByKey(world, "a_siti_sarah"))).toBe(true);
    expect(mayRead(request, await userByKey(world, "a_pemohon"))).toBe(false);
    for (const key of ["a_stor", "a_pelulus", "a_admin"]) expect(mayRead(request, await userByKey(world, key))).toBe(true);
  });
});

describe("receipt on the receive event", () => {
  it("stores the named receiver and the QR channel given by the counter", async () => {
    await forceStatus(REF, "sedia_diambil");
    const request = await requestByRef(world, REF);
    await world.workflow.apply(request, "receive", await userByKey(world, "a_stor"), { receipt: { name: " Cik Aina ", title: "Pembantu Tadbir N19", via: "qr" } });
    const event = (await world.repos.requests.events(request.id)).at(-1)!;
    expect(event).toMatchObject({ action: "receive", receiver_name: "Cik Aina", receiver_title: "Pembantu Tadbir N19", received_via: "qr" });
    expect(receiverOf(event)).toEqual({ name: "Cik Aina", title: "Pembantu Tadbir N19" });
  });

  it("defaults to the acting user confirming digitally, and leaves other events without a receipt", async () => {
    await forceStatus(REF, "sedia_diambil");
    const request = await requestByRef(world, REF);
    const applicant = await userByKey(world, "a_siti_sarah");
    await world.workflow.apply(request, "receive", applicant);
    const events = await world.repos.requests.events(request.id);
    expect(events.at(-1)).toMatchObject({ receiver_name: applicant.name, receiver_title: applicant.title, received_via: "digital" });
    expect(events[0]).toMatchObject({ action: "submit", receiver_name: "", received_via: "" });
  });
});

describe("KewPs8Document Catatan columns and signatories", () => {
  it("is blank beyond the request band until each step has happened", async () => {
    const doc = await kewps8(REF);
    expect(doc.rows.slice(0, 2).map((row) => [row.requestNote, row.approvalNote, row.receiptNote])).toEqual([["", "", ""], ["", "", ""]]);
    expect(doc.applicant.name).toBe("Siti Sarah binti Mohamad");
    expect([doc.approver.name, doc.receiver.name, doc.receivedVia]).toEqual(["", "", ""]);
  });

  it("fills Permohonan from the remark or the Stor recommendation, Pelulus from the approve note, Penerimaan from the channel", async () => {
    const stor = await userByKey(world, "a_stor");
    let request = await requestByRef(world, REF);
    const [first, second] = await world.repos.requests.items(request.id);
    await world.workflow.apply(request, "review", stor, { quantities: { [first.id]: 6 }, remarks: { [second.id]: "Stok lama dahulu" } });
    request = await requestByRef(world, REF);
    await world.workflow.apply(request, "approve", await userByKey(world, "a_pelulus"), { note: "Lulus ikut syor." });
    request = await requestByRef(world, REF);
    await world.workflow.apply(request, "prepare", stor);
    request = await requestByRef(world, REF);
    await world.workflow.apply(request, "receive", await userByKey(world, "a_stor"), { receipt: { name: "Cik Aina", title: "Wakil Jabatan", via: "qr" } });
    const doc = await kewps8(REF);
    expect(doc.rows.slice(0, 2).map((row) => [row.qtyRequested, row.requestNote, row.qtyApproved, row.approvalNote, row.qtyReceived, row.receiptNote])).toEqual([
      [10, "Syor Stor: 6", 6, "Lulus ikut syor.", 6, "Imbasan QR Sah"],
      [4, "Stok lama dahulu", 4, "Lulus ikut syor.", 4, "Imbasan QR Sah"],
    ]);
    expect(doc.rows[2]).toMatchObject({ no: null, requestNote: "", approvalNote: "", receiptNote: "" });
    expect(doc.receiver).toEqual({ name: "Cik Aina", title: "Wakil Jabatan", date: "2026-11-15T10:00:00+08:00" });
    expect(doc.approver).toMatchObject({ name: "Datin Noraini binti Sulaiman", title: "Ketua Jabatan / Pengarah Khidmat Pengurusan" });
    expect(doc.receivedVia).toBe("qr");
  });

  it("uses the default approval text when the approver left no note, and the digital channel for seeded applicant receipts", async () => {
    const seeded = await kewps8("GOCART/MPS/2026/001");
    expect(seeded.rows[0].receiptNote).toBe("Pengesahan Digital Pemohon");
    expect(seeded.receiver.name).toBe("Ahmad Razali bin Hassan");
    expect((await kewps8("GOCART/MPS/2026/006")).rows[0].receiptNote).toBe("Imbasan QR Sah");
    await forceStatus(REF, "menunggu_kelulusan");
    await world.workflow.apply(await requestByRef(world, REF), "approve", await userByKey(world, "a_pelulus"));
    expect((await kewps8(REF)).rows[0].approvalNote).toBe("Diluluskan");
  });
});

describe("KpiBoard stage spans from stage_baselines", () => {
  async function bars(): Promise<(number | null)[]> {
    const [kpis, baselines, events] = await Promise.all([world.repos.kpi.kpis(), world.repos.kpi.baselines(), world.repos.kpi.eventTimes()]);
    return new KpiBoard({ kpis, baselines, events, requestCount: seed.requests.length, t }).stageBars().map((bar) => bar.measured);
  }

  it("measures each stage between its two actions and draws no bar for a stage without a span", async () => {
    expect(seed.stage_baselines.map((row) => [row.stage, row.from_action, row.to_action])).toEqual([
      ["pengisian", null, null], ["semakan_stor", "submit", "review"], ["kelulusan", "review", "approve"], ["pengeluaran", "approve", "receive"]]);
    const measured = await bars();
    expect(measured[0]).toBeNull();
    expect(measured.slice(1).every((value) => typeof value === "number" && value >= 0)).toBe(true);
  });

  it("follows an admin edit of the span", async () => {
    const before = await bars();
    await world.repos.tables.update("stage_baselines", "kelulusan", { from_action: "submit", to_action: "approve" });
    await world.repos.tables.update("stage_baselines", "pengeluaran", { from_action: null, to_action: null });
    const after = await bars();
    expect(after[2]).toBeCloseTo((before[1] ?? 0) + (before[2] ?? 0), 6);
    expect(after[3]).toBeNull();
  });
});
