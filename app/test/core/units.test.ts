import { describe, expect, it } from "vitest";
import { Copy } from "../../src/core/copy";
import { nextRef } from "../../src/core/ids";
import { Theme } from "../../src/core/theme";
import type { ThemeTokenRow } from "../../src/core/types";
import { theme as seededTheme } from "./helpers";

function tokens(values: Record<string, string>): ThemeTokenRow[] {
  return Object.entries(values).map(([name, value], sort) => ({ name, value, label_key: "", grp: "", sort }));
}

describe("ids.nextRef", () => {
  const format = "GOCART/MPS/{tahun}/{bil:3}";

  it("continues after the highest number of the same year", () => {
    expect(nextRef(format, 2026, ["GOCART/MPS/2026/001", "GOCART/MPS/2026/006", "GOCART/MPS/2025/041"])).toBe("GOCART/MPS/2026/007");
  });

  it("restarts at 1 in a new year and ignores foreign formats", () => {
    expect(nextRef(format, 2027, ["GOCART/MPS/2026/006", "BPSI/MPS/2027/009"])).toBe("GOCART/MPS/2027/001");
  });

  it("follows an edited format, with or without padding", () => {
    expect(nextRef("MPS-{bil}/{tahun}", 2026, ["MPS-9/2026"])).toBe("MPS-10/2026");
    expect(nextRef("STOR.{tahun}.{bil:5}", 2026, [])).toBe("STOR.2026.00001");
    expect(nextRef(format, 2026, ["GOCART/MPS/2026/999"])).toBe("GOCART/MPS/2026/1000");
  });
});

describe("Theme", () => {
  it("derives tint, deep and line shades from the base when they are left empty", () => {
    const resolved = new Theme(tokens({ dakwat: "#B71C1C", "dakwat-tint": "", "dakwat-deep": "", "dakwat-line": "" })).resolved();
    expect(resolved.get("dakwat-tint")).toBe("#F6E4E4");
    expect(resolved.get("dakwat-deep")).toBe("#7C1313");
    expect(resolved.get("dakwat-line")).toBe("#E9BBBB");
  });

  it("re-derives when only the base is edited, and keeps explicit shades", () => {
    const resolved = new Theme(tokens({ dakwat: "#004488", "dakwat-tint": "", "dakwat-deep": "#001122" })).resolved();
    expect(resolved.get("dakwat-tint")).toBe("#E0E9F1");
    expect(resolved.get("dakwat-deep")).toBe("#001122");
  });

  it("emits every token as a CSS variable and drops unsafe values", () => {
    const css = new Theme(tokens({ paper: "#F5F1E8", evil: "red;}</style><script>", "orphan-tint": "" })).css();
    expect(css).toBe(":root{--paper:#F5F1E8}");
  });

  it("seeds the crimson primary with a Ditolak colour that is not the primary", () => {
    const resolved = new Theme(seededTheme.map((row, sort) => ({ ...row, label_key: "", sort }))).resolved();
    expect(resolved.get("dakwat")).toBe("#B71C1C");
    expect(resolved.get("dakwat-deep")).toBe("#7F0000");
    expect(resolved.get("st-tolak")).not.toBe(resolved.get("dakwat"));
    expect([...resolved.values()].every((value) => /^#[0-9A-F]{6}$/i.test(value))).toBe(true);
  });
});

describe("Copy", () => {
  it("fills {placeholders} and leaves unknown ones visible", () => {
    const copy = new Copy(new Map([["hello", "Hai {name}, {count} item {x}"]]));
    expect(copy.t("hello", { name: "Ali", count: 3 })).toBe("Hai Ali, 3 item {x}");
  });

  it("marks a missing key as \u27E6key\u27E7 and logs it once", () => {
    const logged: string[] = [];
    const copy = new Copy(new Map(), (message) => logged.push(message));
    expect(copy.t("nav.tiada")).toBe("\u27E6nav.tiada\u27E7");
    copy.t("nav.tiada");
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain("nav.tiada");
    expect([...copy.missing]).toEqual(["nav.tiada"]);
  });
});
