import { describe, expect, it } from "vitest";
import { PAGE_SIZE, pageLinks, pageNumber, pageWindow, slicePage } from "../../src/core/paging";

describe("paging", () => {
  it("reads ?page= as a whole number >= 1", () => {
    expect([pageNumber("3"), pageNumber("0"), pageNumber("-2"), pageNumber("x"), pageNumber(undefined), pageNumber("2.5")]).toEqual([3, 1, 1, 1, 1, 1]);
  });

  it("clamps the page and gives its offset", () => {
    expect(pageWindow(0, 4)).toEqual({ page: 1, pages: 1, offset: 0 });
    expect(pageWindow(PAGE_SIZE + 1, 9)).toEqual({ page: 2, pages: 2, offset: PAGE_SIZE });
  });

  it("slices in-memory rows into pages of at most PAGE_SIZE", () => {
    const rows = Array.from({ length: 25 }, (_, index) => index);
    expect(slicePage(rows, 1).rows).toHaveLength(PAGE_SIZE);
    expect(slicePage(rows, 3)).toMatchObject({ rows: [20, 21, 22, 23, 24], page: 3, pages: 3, total: 25 });
    expect(slicePage(rows, 99).page).toBe(3);
  });

  it("builds page links that keep the other query and drop page 1", () => {
    const link = pageLinks("/katalog", { q: "pen", kategori: undefined });
    expect([link(1), link(2)]).toEqual(["/katalog?q=pen", "/katalog?q=pen&page=2"]);
    expect(pageLinks("/kelulusan", { p: 2 }, "d")(3)).toBe("/kelulusan?p=2&d=3");
  });
});
