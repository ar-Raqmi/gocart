"""UX acceptance test: what ar-Raqmi hit by hand on 15 Nov 2026, turned into checks that can fail.

1. Adding to cart must not reload the page or move the scroll position; the badge and a visible confirmation update.
2. Quantity is chosen with - / + buttons (holding + keeps counting up), never below 1; typing still works.
3. Without JavaScript the same forms still work (POST -> redirect).
4. Every page of every role fits the window at 1440, 1280, 1024, 768 and 390 px: no sideways page scroll and no
   text squeezed into a sliver column (the masthead bug).
Selectors the views must provide: [data-qty] wrapping button[data-step="-1"], input[name=qty], button[data-step="1"];
the cart badge [data-cart-count]; a live confirmation element [role=status] that is visible after adding.
The official KEW.PS-8 sheet is a fixed A4 layout: mark it [data-fixed-layout] and let it scroll inside its own
container, so its narrow official columns are exempt from the squeeze check but the page itself must not overflow.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harness import GoCartApp, check, demo_login  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 8800
WIDTHS = (1440, 1280, 1024, 768, 390)
PAGES = {
    "pemohon": ["/katalog", "/troli", "/permohonan", "/permohonan/2", "/dokumen/kewps8/1"],
    "stor": ["/stor", "/stor/permohonan/3", "/stor/serahan", "/stor/serahan?tab=serah", "/stor/serahan?tab=selesai", "/stor/serahan/imbas", "/stor/inventori", "/stor/inventori/baru"],
    "pelulus": ["/kelulusan"],
    "admin": ["/admin", "/admin/permohonan", "/admin/audit", "/admin/tetapan", "/admin/teks", "/admin/tema",
              "/admin/data/stok", "/admin/data/pengguna"],
}
# A visible text block narrower than this with 3+ words wrapped over 3+ lines is a squeezed column.
SQUEEZE_WIDTH = 96
SQUEEZED_JS = """(limit) => [...document.querySelectorAll('body *')].filter((el) => {
  if (el.children.length || !el.textContent.trim() || el.closest('[data-fixed-layout]')) return false;
  const style = getComputedStyle(el), box = el.getBoundingClientRect();
  if (style.visibility === 'hidden' || box.width === 0 || box.height === 0) return false;
  const words = el.textContent.trim().split(/\\s+/).length;
  const lines = Math.round(box.height / (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2));
  return box.width < limit && words >= 3 && lines >= 3;
}).map((el) => el.textContent.trim().slice(0, 50))"""


def badge(page):
    return int(page.locator("[data-cart-count]").first.inner_text().strip() or 0)


def qty_value(control):
    return int(control.locator("input[name=qty]").input_value())


def check_stepper(page):
    control = page.locator(".plate [data-qty]").first
    plus, minus = control.locator('button[data-step="1"]'), control.locator('button[data-step="-1"]')
    check(plus.count() == 1 and minus.count() == 1, "catalog quantity has - and + buttons")
    for _ in range(3):
        plus.click()
    check(qty_value(control) == 4, f"+ three times -> 4 (got {qty_value(control)})")
    for _ in range(6):
        minus.click()
    check(qty_value(control) == 1, f"- never goes below 1 (got {qty_value(control)})")
    box = plus.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.wait_for_timeout(1500)
    page.mouse.up()
    check(qty_value(control) > 4, f"holding + keeps counting up (reached {qty_value(control)})")
    control.locator("input[name=qty]").fill("7")
    check(qty_value(control) == 7, "typing a quantity still works")


def check_add_without_reload(page):
    navigations = []
    page.on("framenavigated", lambda frame: frame == page.main_frame and navigations.append(frame.url))
    plate = page.locator(".plate").nth(7)
    plate.scroll_into_view_if_needed()
    page.mouse.wheel(0, 120)
    page.wait_for_timeout(200)
    before_y, before_badge = page.evaluate("scrollY"), badge(page)
    plate.locator('[data-qty] button[data-step="1"]').click()
    plate.locator("button[type=submit]").click()
    page.wait_for_timeout(1200)
    check(not navigations, f"adding to cart does not reload the page (navigations: {navigations})")
    check(abs(page.evaluate("scrollY") - before_y) <= 2, f"scroll position kept ({before_y} -> {page.evaluate('scrollY')})")
    check(badge(page) == before_badge + 2, f"badge {before_badge} -> {badge(page)} (+2)")
    check(page.locator("[role=status]:visible").count() >= 1, "a visible confirmation appears")


def check_troli_stepper(page, app):
    page.goto(app.url("/troli"))
    control = page.locator("[data-qty]").first
    before = qty_value(control)
    control.locator('button[data-step="1"]').click()
    page.wait_for_timeout(1000)
    page.goto(app.url("/troli"))
    check(qty_value(page.locator("[data-qty]").first) == before + 1, f"troli + saves the new quantity ({before} -> {before + 1})")


def check_no_js(browser, app):
    context = browser.new_context(java_script_enabled=False)
    page = context.new_page()
    demo_login(page, app, "pemohon")
    page.goto(app.url("/katalog"))
    before = badge(page)
    page.locator(".plate").first.locator("input[name=qty]").fill("3")
    page.locator(".plate").first.locator("button[type=submit]").click()
    page.wait_for_load_state("load")
    check(badge(page) == before + 3, f"without JavaScript adding still works ({before} -> {badge(page)})")
    context.close()


def check_layouts(browser, app):
    """Collects every layout fault across widths and pages first, so one run lists them all."""
    faults = []
    for width in WIDTHS:
        context = browser.new_context(viewport={"width": width, "height": 900})
        page = context.new_page()
        for role, paths in PAGES.items():
            demo_login(page, app, role)
            for path in paths:
                status = page.goto(app.url(path)).status
                overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                squeezed = page.evaluate(SQUEEZED_JS, SQUEEZE_WIDTH)
                if status != 200 or overflow > 1 or squeezed:
                    faults.append(f"{width}px {path}: status {status}, sideways overflow {overflow}px, squeezed {squeezed[:3]}")
        context.close()
    print("\n".join(faults))
    check(not faults, f"every page fits every width ({len(faults)} faults listed above)")


def test_ux():
    with GoCartApp("ux", PORT) as app, sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        demo_login(page, app, "pemohon")
        page.goto(app.url("/katalog"))
        check_stepper(page)
        check_add_without_reload(page)
        check_troli_stepper(page, app)
        check_no_js(browser, app)
        check_layouts(browser, app)
        browser.close()
    print("UX PASSED")


if __name__ == "__main__":
    test_ux()
