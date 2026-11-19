"""Stor + Pelulus + KEW.PS-8 journey on a fresh state: review -> approve -> prepare (QR), reject path, inventory, document.

Run: env -u PYTHONPATH ../tools/.venv/bin/python test/e2e/test_stor.py   (from app/, or `npm run e2e`)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness import APP_DIR, GoCartApp, MISSING_MARK, check, demo_login, path_of, printed_pages, seed_json, shot, sql  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 8797
VIEWPORT = {"width": 1280, "height": 900}
SEED = seed_json("seed.json")
SETTINGS = {row["key"]: row["value"] for row in SEED["settings"]}
STATUS = {row["code"]: row["label"] for row in SEED["statuses"]}
USERS = {row["key"]: row for row in SEED["users"]}
REQUESTS = {row["ref_no"]: row for row in SEED["requests"]}
REVIEW_REF, REJECT_REF, DOC_REF = "GOCART/MPS/2026/003", "GOCART/MPS/2026/004", "GOCART/MPS/2026/001"


def visit(page, app, path, status=200):
    response = page.goto(app.url(path))
    check(response.status == status, f"GET {path} -> {status} (got {response.status})")
    check(MISSING_MARK not in page.content(), f"{path}: no missing copy keys")
    return response


def login(page, app, role):
    page.context.clear_cookies()
    demo_login(page, app, role)


def request_href(page, ref, link_text=None):
    row = page.locator("tr", has_text=ref)
    link = row.locator("a", has_text=link_text) if link_text else row.locator("a").first
    return link.first.get_attribute("href")


def stamp_text(page):
    return page.locator(".dgrid .stamp").inner_text().strip().lower()


def stor_review(page, app):
    login(page, app, "stor")
    visit(page, app, "/stor")
    check(page.locator(".stats").count() == 0, "/stor: the queue is the page, no stat band")
    shot(page, "stor-home")
    href = request_href(page, REVIEW_REF)
    visit(page, app, href)
    boxes = page.locator('input[name^="qty_"]')
    check(boxes.count() == len(REQUESTS[REVIEW_REF]["items"]), "review: one Kuantiti Disyorkan box per item")
    check(page.locator(".baki .mono").count() == boxes.count(), "review: Baki Fizikal Stor shown per item")
    stock = {item["code"]: item["balance"] for item in SEED["stock_items"]}
    for row in page.locator("table.cmp tbody tr").all():
        code = row.locator(".ref").inner_text().strip()
        asked = int(row.locator("td").nth(2).inner_text().strip())
        marker = row.locator(".cover")
        check(("ok" in (marker.get_attribute("class") or "")) == (stock[code] >= asked), f"review: {code} balance {stock[code]} vs asked {asked} marked {marker.inner_text().strip()}")
    shot(page, "stor-review")
    first = REQUESTS[REVIEW_REF]["items"][0]
    lowered = first["qty_requested"] - 2
    boxes.first.fill(str(lowered))
    page.fill('input[name="note"]', "Dikurangkan mengikut kuota bulanan.")
    page.click('button[data-action="review"]')
    page.wait_for_load_state("load")
    check(stamp_text(page) == STATUS["menunggu_kelulusan"].lower(), f"review -> {STATUS['menunggu_kelulusan']}")
    check("Dikurangkan mengikut kuota bulanan." in page.content(), "review note is in the history")
    return href.rsplit("/", 1)[1], first["code"], lowered


def stor_reject(page, app):
    visit(page, app, "/stor")
    href = request_href(page, REJECT_REF)
    visit(page, app, href)
    with page.expect_response(lambda r: r.url.endswith("/reject")) as refused:
        page.click('button[data-action="reject"]')
    check(refused.value.status == 422 and page.locator(".form-error").count() == 1, "reject without a note -> 422 with a message")
    page.fill('input[name="note"]', "Stok kertas A4 diperlukan untuk mesyuarat penuh.")
    page.click('button[data-action="reject"]')
    page.wait_for_load_state("load")
    check(stamp_text(page) == STATUS["ditolak"].lower(), f"reject with a note -> {STATUS['ditolak']}")


def pelulus_approve(page, app, request_id, code, lowered):
    login(page, app, "pelulus")
    visit(page, app, "/kelulusan")
    check(page.locator("tr", has_text=REVIEW_REF).count() == 1, "/kelulusan lists the reviewed request")
    visit(page, app, f"/kelulusan/{request_id}")
    row = page.locator("tr", has_text=code)
    check(row.locator(".syr").inner_text().strip() == str(lowered), f"Dimohon vs Disyorkan: {code} recommended {lowered}")
    check("Dikurangkan mengikut kuota bulanan." in page.content(), "stor note shown to the approver")
    shot(page, "pelulus-decide")
    page.fill('input[name="note"]', "Diluluskan mengikut syor stor.")
    page.click('button[data-action="approve"]')
    page.wait_for_load_state("load")
    check(path_of(page) == "/kelulusan", "approve redirects to /kelulusan (303)")
    check(page.locator(".rf-row").count() == 0, "/kelulusan holds only the queue, no decided list")
    visit(page, app, "/kelulusan/selesai")
    check(page.locator(".rf-row", has_text=REVIEW_REF).count() == 1, "/kelulusan/selesai lists the decided request")
    visit(page, app, f"/kelulusan/{request_id}")
    check(stamp_text(page) == STATUS["diluluskan"].lower(), f"approve -> {STATUS['diluluskan']}")
    check(page.locator("tr", has_text=code).locator(".lul").inner_text().strip() == str(lowered), f"qty_approved = recommended ({lowered})")
    response = page.goto(app.url("/stor"))
    check(response.status == 403, "pelulus cannot open /stor (403)")


def stor_prepare(page, app, request_id):
    login(page, app, "stor")
    visit(page, app, f"/stor/permohonan/{request_id}")
    check(page.locator('input[name^="qty_"]').count() > 0, "issue form shows Dikeluarkan inputs")
    page.click('button[data-action="prepare"]')
    page.wait_for_load_state("load")
    check(stamp_text(page) == STATUS["sedia_diambil"].lower(), f"prepare -> {STATUS['sedia_diambil']}")
    token = SETTINGS["qr_format"].replace("{ref}", REVIEW_REF.replace("/", "-"))
    check(page.locator(".qrbox .tok").inner_text().strip() == token, f"QR token generated: {token}")
    svg = page.request.get(app.url(f"/qr/{request_id}.svg"))
    check(svg.status == 200 and svg.headers["content-type"] == "image/svg+xml", "/qr/:id.svg serves the QR")


def kewps8(page, app):
    visit(page, app, "/stor/serahan?tab=selesai")
    href = request_href(page, DOC_REF, "KEW.PS-8")
    visit(page, app, href)
    paper = page.locator(".paper")
    text = paper.inner_text()
    for key in ("kewps8_circular", "kewps8_annex", "kewps8_code", "kewps8_title", "kewps8_subtitle"):
        check(SETTINGS[key] in text, f"KEW.PS-8 header from setting {key}")
    check(paper.locator("tbody tr").count() == int(SETTINGS["kewps8_rows"]), f"KEW.PS-8 has {SETTINGS['kewps8_rows']} rows (setting kewps8_rows)")
    check(paper.locator("thead tr").nth(1).locator("th").count() == 9, "KEW.PS-8 has the 9 columns")
    actors = {event["action"]: USERS[event["actor"]]["name"] for event in REQUESTS[DOC_REF]["events"]}
    for action in ("submit", "approve", "receive"):
        check(actors[action] in paper.locator("tfoot").inner_text(), f"signature from the {action} event: {actors[action]}")
    for item in REQUESTS[DOC_REF]["items"]:
        cells = [cell.strip() for cell in paper.locator("tbody tr", has_text=item["code"]).locator("td").all_inner_texts()]
        check(cells[2] == str(item["qty_requested"]) and cells[5] == str(item["qty_approved"]) and cells[7] == str(item["qty_received"]), f"{item['code']}: dimohon/diluluskan/diterima {cells[2]}/{cells[5]}/{cells[7]}")
    font = paper.evaluate("el => getComputedStyle(el).fontFamily")
    check(font.startswith("Arial"), f"form font is Arial ({font})")
    shot(page, "kewps8")
    pages, size = printed_pages(page)
    check(pages == 1 and size == [842, 595], f"page.pdf: {pages} page(s), {size} pt = A4 landscape")
    return href


def kewps8_access(page, app, href, foreign_id):
    login(page, app, "pemohon")
    visit(page, app, href)
    other = page.request.get(app.url(f"/dokumen/kewps8/{foreign_id}"))
    check(other.status == 403, "pemohon cannot open another applicant's KEW.PS-8 (403)")


def inventory(page, app):
    login(page, app, "stor")
    visit(page, app, "/stor/inventori")
    item = SEED["stock_items"][1]
    row = page.locator("tr", has_text=item["code"]).first
    row.locator('input[name="balance"]').fill("77")
    row.locator("button").click()
    page.wait_for_load_state("load")
    check(page.locator("tr", has_text=item["code"]).first.locator(".bigbal").inner_text().strip() == "77", f"Kemaskini Baki: {item['code']} {item['balance']} -> 77")
    audit = sql(app, f"SELECT action FROM audit_log WHERE action LIKE '%{item['code']}%' ORDER BY id DESC LIMIT 1")
    check(audit and "77" in audit[0]["action"], f"balance change audited: {audit[0]['action'] if audit else None}")
    shot(page, "stor-inventori")
    visit(page, app, "/stor/inventori/baru")
    page.fill('input[name="code"]', "STK-099")
    page.fill('input[name="name"]', "Pen Penanda Kalis Air")
    page.select_option('select[name="category_id"]', index=1)
    page.fill('input[name="unit"]', "Kotak")
    page.fill('input[name="balance"]', "25")
    page.set_input_files('input[name="photo"]', str(APP_DIR / "seed" / "media" / "stok" / "STK-001.png"))
    page.locator('form[action="/stor/inventori/baru"] button[type=submit]').click()
    page.wait_for_load_state("load")
    check(path_of(page) == "/stor/inventori", "new stock item saved, back on /stor/inventori")
    visit(page, app, "/stor/inventori?page=2")
    check(page.locator("tr", has_text="STK-099").count() >= 1, "new stock item STK-099 listed on the last page of /stor/inventori")
    photo = page.request.get(app.url("/media/stok/STK-099.png"))
    check(photo.status == 200 and photo.headers["content-type"] == "image/png", "photo stored in R2 under stok/STK-099.png")


def test_stor():
    with GoCartApp("stor", PORT) as app, sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_context(viewport=VIEWPORT).new_page()
        request_id, code, lowered = stor_review(page, app)
        stor_reject(page, app)
        pelulus_approve(page, app, request_id, code, lowered)
        stor_prepare(page, app, request_id)
        href = kewps8(page, app)
        kewps8_access(page, app, href, request_id)
        inventory(page, app)
        browser.close()
    print("STOR PASSED")


if __name__ == "__main__":
    test_stor()
