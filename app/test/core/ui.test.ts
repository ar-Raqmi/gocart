import { describe, expect, it } from "vitest";
import type { StatusRow, WorkflowStepRow } from "../../src/core/types";
import type { StockItemRow } from "../../src/core/types";
import { ledger, plate, stamp, tracker } from "../../src/ui/components";
import { button, modalPage } from "../../src/ui/forms";
import { html, raw } from "../../src/ui/html";
import { activeNav, wordmark } from "../../src/ui/layout";
import { seed } from "./helpers";

const steps = seed.workflow_steps as WorkflowStepRow[];
const statuses = new Map(seed.statuses.map((row, sort) => [row.code, { ...row, sort } as StatusRow]));

function states(statusCode: string): string[] {
  const markup = tracker(steps, statuses.get(statusCode)).toString();
  return [...markup.matchAll(/class="tk ([a-z]*)"/g)].map((match) => match[1]);
}

describe("html``", () => {
  it("escapes interpolated text, keeps nested html`` and raw(), and drops null/false", () => {
    const evil = `<script>alert("x")</script>`;
    const out = html`<p title="${evil}">${evil}${html`<b>${"&"}</b>`}${[html`<i>1</i>`, "2"]}${null}${false}${raw("<hr>")}</p>`.toString();
    expect(out).toBe(`<p title="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;<b>&amp;</b><i>1</i>2<hr></p>`);
  });
});

describe("components", () => {
  it("draws a stamp from the status row and refuses unsafe token names", () => {
    expect(stamp(statuses.get("ditolak")).toString()).toContain(`class="stamp ss-tolak "`);
    expect(stamp(statuses.get("ditolak")).toString()).toContain("--c:var(--st-tolak);--t:var(--st-tolak-tint)");
    const hostile = { ...statuses.get("selesai")!, color_token: "x);background:url(evil", stamp_style: `"><script>` };
    expect(stamp(hostile).toString()).toContain(`class="stamp ss-semakan " style="--c:var(--ink);--t:var(--ink-tint)"`);
  });

  it("places the tracker from statuses.step_no: done, current, complete, halted", () => {
    expect(states("menunggu_semakan_stor")).toEqual(["done", "current", "", "", "", ""]);
    expect(states("sedia_diambil")).toEqual(["done", "done", "done", "done", "current", ""]);
    expect(states("selesai")).toEqual(["done", "done", "done", "done", "done", "done"]);
    expect(states("ditolak")).toEqual(["done", "done", "rejected", "", "", ""]);
  });

  it("marks the nav entry with the longest matching path, and splits the wordmark", () => {
    const nav = ["/stor", "/stor/inventori"].map((path, id) => ({ id, role_code: "stor", path, label_key: "", icon: "", sort: id, also: "" }));
    expect(activeNav(nav, "/stor/inventori/baru")?.path).toBe("/stor/inventori");
    expect(activeNav(nav, "/stor/permohonan/3")?.path).toBe("/stor");
    expect(activeNav(nav, "/storan")).toBeUndefined();
    expect(wordmark("GoCart").toString()).toBe("Go<em>Cart</em>");
    expect(wordmark("e-Stor <b>").toString()).toBe("e-Stor &lt;b&gt;");
  });

  it("lights a nav entry for its extra `also` prefixes, longest prefix first", () => {
    const row = (id: number, path: string, also: string) => ({ id, role_code: "pemohon", path, label_key: "", icon: "", sort: id, also });
    const nav = [row(1, "/katalog", "/troli  /bakul"), row(2, "/permohonan", ""), row(3, "/arkib", "/troli/lama")];
    expect(activeNav(nav, "/troli")?.path).toBe("/katalog");
    expect(activeNav(nav, "/bakul/3")?.path).toBe("/katalog");
    expect(activeNav(nav, "/troli/lama/2")?.path).toBe("/arkib");
    expect(activeNav(nav, "/trolia")).toBeUndefined();
  });

  it("ledger takes a table class, plate a details slot, button a formaction, modalPage a head seal", () => {
    expect(ledger([{ label: "Kod" }], [], { compact: true, className: "cmp" }).toString()).toContain(`<table class="ledger compact cmp">`);
    expect(ledger([{ label: "Kod" }], []).toString()).toContain(`<table class="ledger">`);
    const item = { code: "STK-001", name: "Kertas", unit: "Rim", image_key: null, category_name: "Kertas" } as StockItemRow;
    const withDetails = plate(item, { details: html`<dl>Putih</dl>`, action: html`<form></form>` }).toString();
    expect(withDetails).toContain(`<div class="plate-details"><dl>Putih</dl></div>\n  <div class="plate-act"><form></form></div>`);
    expect(plate(item).toString()).not.toContain("plate-details");
    expect(button("Lulus", { variant: "buku", formaction: "/kelulusan/3/approve", action: "approve" }).toString())
      .toContain(`<button class="btn btn-buku" type="submit" formaction="/kelulusan/3/approve" data-action="approve">`);
    expect(button("Simpan").toString()).toContain(`<button class="btn" type="submit">`);
    const modal = { title: "Troli", body: "", closeHref: "/katalog", closeLabel: "Tutup" };
    expect(modalPage(modal).toString()).toContain(`<div class="modal-head"><h2 class="h2">Troli</h2>`);
  });
});
