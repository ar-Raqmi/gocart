"""Pemohon + Penerima e2e: katalog -> troli -> submit -> my requests; applicant receipt; counter QR receipt; role fences.

Run: env -u PYTHONPATH ../tools/.venv/bin/python test/e2e/test_pemohon.py   (from app/, or `npm run e2e`)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness import PAGE_SIZE, GoCartApp, MISSING_MARK, cart_change, check, demo_login, path_of, seed_json, shot, sql, submit_cart  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 8796
VIEWPORT = {"width": 1280, "height": 900}
SEED = seed_json("seed.json")
STATUS_LABEL = {row["code"]: row["label"] for row in SEED["statuses"]}
COUNTER_TOKEN = "QR-MPS-2026-002-VERIFIED"


def request_seed(ref_no):
    return next(row for row in SEED["requests"] if row["ref_no"] == ref_no)


def balances(app, codes):
    rows = sql(app, "SELECT code, balance FROM stock_items WHERE code IN (%s)" % ",".join(f"'{code}'" for code in codes))
    return {row["code"]: row["balance"] for row in rows}


def request_row(app, ref_no):
    return sql(app, f"SELECT id, status FROM requests WHERE ref_no = '{ref_no}'")[0]


def visit(page, app, path, expect=200):
    response = page.goto(app.url(path))
    check(response.status == expect, f"GET {path} -> {expect}")
    check(MISSING_MARK not in page.content(), f"{path}: no missing copy keys")
    return response


def badge(page):
    return int(page.locator(".masthead .cartbtn .badge").inner_text())


def check_katalog(page, app):
    page.goto(app.url("/katalog"))
    check(path_of(page) == "/", "signed out: /katalog redirects to the login page")
    demo_login(page, app, "pemohon")
    check(path_of(page) == "/katalog", "pemohon demo login lands on /katalog")
    visit(page, app, "/katalog")
    active = [item for item in SEED["stock_items"] if item.get("active", 1)]
    check(page.locator("article.plate").count() == PAGE_SIZE and page.locator(".pager").count() == 1, f"katalog page 1 shows {PAGE_SIZE} of {len(active)} items with a pager")
    check(page.locator("article.plate img[src^='/media/']").count() >= PAGE_SIZE - 1, "plates show photos from /media/")
    visit(page, app, "/katalog?page=2")
    check(page.locator("article.plate").count() == len(active) - PAGE_SIZE, f"katalog page 2 shows the remaining {len(active) - PAGE_SIZE} items")
    visit(page, app, "/katalog?page=99")
    check(page.locator("article.plate").count() == len(active) - PAGE_SIZE, "an out-of-range page falls back to the last page")
    visit(page, app, "/katalog")
    sheet = page.locator("main.sheet").inner_text()  # rendered text only (no <style>)
    check("RM" not in sheet and str(active[0]["balance"]) not in sheet.split(), "no price and no balance shown to Pemohon")
    shot(page, "pemohon-katalog")
    page.fill("input[name=q]", "Kertas A4")
    page.locator("form.kat-filter button[type=submit]").click()
    names = page.locator("article.plate .plate-name").all_text_contents()
    check(names and all("Kertas A4" in name for name in names), f"search q=Kertas A4 -> {names}")
    category = SEED["stock_items"][2]["category"]
    page.fill("input[name=q]", "")
    page.select_option("select[name=kategori]", label=category)
    page.locator("form.kat-filter button[type=submit]").click()
    cats = set(page.locator("article.plate .plate-cat").all_text_contents())
    check(cats == {category}, f"category filter -> only {category}")


def add_to_cart(page, app, code, qty):
    page.goto(app.url(f"/katalog?q={code}"))
    plate = page.locator("article.plate", has_text=code)
    plate.locator("input[name=qty]").fill(str(qty))
    submit_cart(page, plate.locator("form"))


def line_qty(page, code):
    return page.locator(".ci", has_text=code).locator("input[name=qty]").input_value()


def check_troli(page, app):
    add_to_cart(page, app, "STK-001", 3)
    add_to_cart(page, app, "STK-004", 2)
    check(badge(page) == 5 and page.locator("article.plate.in-cart").count() == 1, "2 lines, 5 units in cart: badge shows 5, plate marked in-cart")
    visit(page, app, "/troli")
    check(page.locator(".ci").count() == 2, "troli lists the 2 lines")
    cart_change(page, lambda: page.locator(".ci", has_text="STK-001").locator('[data-qty] button[data-step="1"]').click())
    check(badge(page) == 6, "+ on a troli line saves without a reload: badge 6")
    box = page.locator(".ci", has_text="STK-004").locator("input[name=qty]")
    box.fill("5")
    cart_change(page, lambda: box.press("Enter"))
    visit(page, app, "/troli")
    check(line_qty(page, "STK-001") == "4" and line_qty(page, "STK-004") == "5", "after a reload: + kept STK-001 at 4, typed qty + Enter kept STK-004 at 5")
    shot(page, "pemohon-troli")
    with page.expect_response(lambda r: r.url.endswith("/troli/hantar")) as empty:
        page.locator("button[form=troli-hantar]").click()
    check(empty.value.status == 422 and page.locator(".field-error").count() == 1, "submit without Tujuan -> 422 with field error")


def check_submit(page, app):
    page.fill("textarea[name=purpose]", "Bekalan mesyuarat bulanan unit (ujian e2e)")
    page.locator("button[form=troli-hantar]").click()
    page.wait_for_load_state("load")
    ref = "GOCART/MPS/2026/%03d" % (len(SEED["requests"]) + 1)
    check(path_of(page).startswith("/permohonan/") and ref in page.text_content(".flash"), f"submit -> detail page, flash names {ref}")
    check(badge(page) == 0, "cart emptied after submit")
    detail = page.locator(".entry .ledger tbody tr")
    check(detail.count() == 2, "detail lists 2 request lines")
    visit(page, app, "/permohonan")
    row = page.locator("table.ledger tbody tr", has_text=ref)
    check(row.count() == 1 and STATUS_LABEL["menunggu_semakan_stor"] in row.text_content(), f"{ref} listed as {STATUS_LABEL['menunggu_semakan_stor']}")
    with page.expect_navigation():
        page.select_option("select[name=status]", label=STATUS_LABEL["selesai"])
    refs = page.locator("table.ledger tbody .ref").all_text_contents()
    check(refs == ["GOCART/MPS/2026/001"], f"status filter selesai -> {refs}")
    page.fill("input[name=q]", "002")
    page.locator("form.pm-search button[type=submit]").click()
    check(page.locator("table.ledger tbody .ref").count() == 0, "search inside the selesai filter keeps the filter (002 is not selesai)")
    visit(page, app, "/permohonan?q=002")
    check(page.locator("table.ledger tbody .ref").all_text_contents() == ["GOCART/MPS/2026/002"], "search q=002 -> only GOCART/MPS/2026/002")
    shot(page, "pemohon-permohonan")


def check_applicant_receipt(page, app):
    ref = "GOCART/MPS/2026/002"
    codes = [line["code"] for line in request_seed(ref)["items"]]
    before = balances(app, codes)
    request = request_row(app, ref)
    visit(page, app, f"/permohonan/{request['id']}")
    qr = page.locator(".pd-qr .qrwrap img")
    check(qr.get_attribute("src").startswith("/qr/") and qr.evaluate("img => img.complete && img.naturalWidth > 0"), "ready request shows its QR from /qr/:id.svg")
    check(qr.get_attribute("alt") == request_seed(ref)["qr_token"], "ready request QR carries its token")
    check(page.locator(".tracker .tk").count() == len(SEED["workflow_steps"]), "6-step tracker from workflow_steps")
    check(page.locator(f"a[href='/dokumen/kewps8/{request['id']}']").count() >= 1, "links to /dokumen/kewps8/:id")
    check("Dawai kokot dikurangkan" in page.text_content(".pd-log"), "stor note from request_events is shown")
    shot(page, "pemohon-permohonan-detail")
    page.once("dialog", lambda dialog: dialog.accept())
    page.locator(".pd-qr button[type=submit]").click()
    page.wait_for_load_state("load")
    check(request_row(app, ref)["status"] == "selesai" and STATUS_LABEL["selesai"] in page.text_content(".entry .meta"), f"applicant confirms receipt -> {ref} Selesai")
    after = balances(app, codes)
    issued = {line["code"]: line["qty_issued"] for line in request_seed(ref)["items"]}
    check(all(after[code] == before[code] - issued[code] for code in codes), f"stock deducted {before} -> {after}")
    check(page.locator(".pd-qr").count() == 0, "QR card gone once received")
    visit(page, app, f"/dokumen/kewps8/{request['id']}")
    receiver_block = page.locator("tfoot tr").nth(1).locator("td").last.text_content()
    check("Pengesahan QR" not in receiver_block and "Pengesahan Digital" in receiver_block,
          "KEW.PS-8 receiver block names the digital confirmation, not QR")
    visit(page, app, "/stor", expect=403)
    visit(page, app, "/stor/serahan", expect=403)


def check_counter(page, app):
    ref = next(row["ref_no"] for row in SEED["requests"] if row["qr_token"] == COUNTER_TOKEN)
    codes = [line["code"] for line in request_seed(ref)["items"]]
    before = balances(app, codes)
    page.locator("button.logout").click()
    page.wait_for_load_state("load")
    demo_login(page, app, "stor")
    visit(page, app, "/stor/serahan?tab=serah")
    check(page.locator(".rq-ledger tbody tr").count() == 1 and ref in page.text_content(".rq-ledger"), "Serah tab: one request to hand over (the other ready request was received by its applicant)")
    check(page.locator(".rq-ledger .thumb").count() >= 1, "Serah rows show the item pictures")
    shot(page, "stor-serah")
    visit(page, app, "/stor/serahan?tab=selesai")
    check(page.locator(".rq-ledger tbody tr").count() == 3, "Selesai tab includes the applicant-confirmed receipt")
    visit(page, app, "/stor/serahan/imbas")
    shot(page, "stor-imbas")
    page.fill("input[name=token]", "QR-TIDAK-WUJUD")
    with page.expect_response(lambda r: r.url.endswith("/stor/serahan/sahkan")) as wrong:
        page.locator("form[data-scan-form] button.btn-sedia").click()
    check(wrong.value.status == 422 and "QR-TIDAK-WUJUD" in page.text_content(".qm"), "unknown token -> 422 with message")
    page.fill("input[name=token]", COUNTER_TOKEN)
    page.locator("button[data-scan-lookup]").click()
    page.wait_for_load_state("load")
    check(ref in page.text_content(".scan-req") and page.locator("input[name=name]").input_value(), f"lookup shows {ref}; receiver name prefilled from the user")
    shot(page, "stor-imbas-token")
    page.locator("form[data-scan-form] button.btn-sedia").click()
    page.wait_for_load_state("load")
    check(path_of(page).startswith("/stor/serahan/selesai/") and STATUS_LABEL["selesai"] in page.text_content(".entry"), f"counter receipt -> success page, {ref} Selesai")
    check(request_row(app, ref)["status"] == "selesai", f"{ref} status is selesai in D1")
    after = balances(app, codes)
    issued = {line["code"]: line["qty_issued"] for line in request_seed(ref)["items"]}
    check(all(after[code] == before[code] - issued[code] for code in codes), f"stock deducted {before} -> {after}")
    visit(page, app, "/katalog", expect=403)


def test_pemohon():
    with GoCartApp("pemohon", PORT) as app, sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_context(viewport=VIEWPORT).new_page()
        check_katalog(page, app)
        check_troli(page, app)
        check_submit(page, app)
        check_applicant_receipt(page, app)
        check_counter(page, app)
        browser.close()
    print("PEMOHON PASSED")


if __name__ == "__main__":
    test_pemohon()
