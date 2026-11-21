"""Cross-role journey on a fresh state: one request carried from the cart to a printed KEW.PS-8 by all four roles.

Pemohon adds 2 items and submits -> Stor lowers one quantity with a note -> Pelulus approves -> Stor prepares (QR) ->
The Pegawai Stor types the token at /stor/serahan/imbas with the receiver's name -> Selesai. Then: stock fell by exactly the issued
quantities, KEW.PS-8 has all 9 columns and 3 signature blocks filled and prints on one A4 landscape page, the audit
log has one entry per step, every role is refused on the other roles' URLs, and a POST without the form token is refused.

Run: env -u PYTHONPATH ../tools/.venv/bin/python test/e2e/test_journey.py   (from app/, or `npm run e2e`)
"""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness import MISSING_MARK, GoCartApp, check, demo_login, form_token, path_of, printed_pages, seed_json, shot, sql, submit_cart  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 8799
VIEWPORT = {"width": 1280, "height": 900}
SEED = seed_json("seed.json")
NAV = seed_json("nav.json")
COPY = {**seed_json("copy", "dokumen.json"), **seed_json("copy", "common.json")}
SETTINGS = {row["key"]: row["value"] for row in SEED["settings"]}
STATUS = {row["code"]: row["label"] for row in SEED["statuses"]}
STOCK = {row["code"]: row for row in SEED["stock_items"]}
# The first demo user of each role is the one the quick-login card signs in.
ACTOR = {role: next(user for user in SEED["users"] if user["role"] == role) for role in SEED["roles"]}
# code -> (requested, recommended by Stor); the second line is left as requested.
LINES = {"STK-001": (5, 3), "STK-005": (2, 2)}
PURPOSE = "Bekalan bengkel inovasi jabatan (ujian perjalanan penuh)"
REVIEW_NOTE = "Kertas A4 dikurangkan kepada 3 rim: kuota bulanan."
APPROVE_NOTE = "Diluluskan mengikut syor stor."
RECEIVER = {"name": "Cik Aina binti Rahman", "title": "Pembantu Tadbir N19 (wakil jabatan)"}
PENDING_ID = 3  # seeded request still waiting for Stor review: must survive every refused POST untouched
TODAY = datetime.now(timezone(timedelta(hours=8))).strftime("%d/%m/%Y")


def visit(page, app, path):
    response = page.goto(app.url(path))
    check(response.status == 200 and MISSING_MARK not in page.content(), f"GET {path} -> 200, no missing copy keys")


def balances(app):
    codes = ",".join(f"'{code}'" for code in LINES)
    return {row["code"]: row["balance"] for row in sql(app, f"SELECT code, balance FROM stock_items WHERE code IN ({codes})")}


def status_of(app, request_id):
    return sql(app, f"SELECT status FROM requests WHERE id = {request_id}")[0]["status"]


def pemohon_submits(page, app):
    demo_login(page, app, "pemohon")
    for code, (requested, _) in LINES.items():
        page.goto(app.url(f"/katalog?q={code}"))
        form = page.locator("form.kat-add").first
        form.locator("input[name=qty]").fill(str(requested))
        submit_cart(page, form)
    visit(page, app, "/troli")
    check(page.locator(".ci").count() == len(LINES), f"troli lists the {len(LINES)} items")
    check(page.locator("a.itab.is-active").get_attribute("href") == "/katalog", "/troli lights the katalog tab (nav_items.also)")
    check(page.locator(".modal-head h2").inner_text().strip() == "Troli" and page.locator(".modal-head .seal").count() == 0, "troli head is the title alone")
    page.fill("textarea[name=purpose]", PURPOSE)
    page.locator("button[form=troli-hantar]").click()
    page.wait_for_load_state("load")
    ref = SETTINGS["ref_format"].replace("{tahun}", TODAY[-4:]).replace("{bil:3}", f"{len(SEED['requests']) + 1:03d}")
    check(path_of(page).startswith("/permohonan/") and ref in page.text_content(".flash"), f"submit -> {ref}")
    request_id = int(path_of(page).rsplit("/", 1)[1])
    check(status_of(app, request_id) == "menunggu_semakan_stor", f"{ref} waits for Stor review")
    return request_id, ref


def stor_reviews(page, app, request_id):
    demo_login(page, app, "stor")
    visit(page, app, f"/stor/permohonan/{request_id}")
    check(page.locator("table.ledger.cmp").count() == 1 and page.locator(".modal-head h2").count() == 1, "review page: table.cmp ledger and a plain head")
    for code, (requested, recommended) in LINES.items():
        box = page.locator("tr", has_text=code).locator('input[name^="qty_"]')
        check(box.input_value() == str(requested), f"{code}: recommended box starts at the requested {requested}")
        box.fill(str(recommended))
    page.fill('input[name="note"]', REVIEW_NOTE)
    page.click('button[data-action="review"]')
    page.wait_for_load_state("load")
    check(status_of(app, request_id) == "menunggu_kelulusan", "Stor review -> menunggu_kelulusan")


def pelulus_approves(page, app, request_id):
    demo_login(page, app, "pelulus")
    visit(page, app, f"/kelulusan/{request_id}")
    check(REVIEW_NOTE in page.text_content(".modal-body"), "Pelulus reads the Stor note")
    lowered = page.locator("tr", has_text="STK-001").locator(".syr").inner_text().strip()
    check(lowered == str(LINES["STK-001"][1]), f"Pelulus sees STK-001 recommended {lowered}")
    page.fill('input[name="note"]', APPROVE_NOTE)
    page.click('button[data-action="approve"]')
    page.wait_for_load_state("load")
    check(status_of(app, request_id) == "diluluskan", "approve -> diluluskan")


def stor_prepares(page, app, request_id, ref):
    demo_login(page, app, "stor")
    visit(page, app, f"/stor/permohonan/{request_id}")
    page.click('button[data-action="prepare"]')
    page.wait_for_load_state("load")
    token = SETTINGS["qr_format"].replace("{ref}", ref.replace("/", "-"))
    check(page.locator(".qrbox .tok").inner_text().strip() == token, f"prepare -> QR token {token}")
    check(status_of(app, request_id) == "sedia_diambil", "prepare -> sedia_diambil")
    return token


def stor_hands_over(page, app, request_id, ref, token):
    demo_login(page, app, "stor")
    visit(page, app, "/stor/serahan/imbas")
    page.fill("input[name=token]", token)
    page.fill("input[name=name]", RECEIVER["name"])
    page.fill("input[name=title]", RECEIVER["title"])
    page.locator("button[data-scan-lookup]").click()
    page.wait_for_load_state("load")
    check(ref in page.text_content(".scan-req") and "_csrf" not in page.url, f"manual token entry finds {ref}; the form token stays out of the URL")
    check(page.locator(".scanner .sframe img").evaluate("img => img.complete && img.naturalWidth > 0"), "scanner frame shows the QR from /qr/:id.svg")
    check(page.locator("input[name=name]").input_value() == RECEIVER["name"], "typed receiver name survives the lookup")
    page.locator("form[data-scan-form] button.btn-sedia").click()
    page.wait_for_load_state("load")
    check(path_of(page) == f"/stor/serahan/selesai/{request_id}" and STATUS["selesai"] in page.text_content(".entry"), f"confirm -> {STATUS['selesai']}")
    check(RECEIVER["name"] in page.text_content(".note"), "success page names the receiver")
    check(status_of(app, request_id) == "selesai", f"{ref} is selesai in D1")
    visit(page, app, "/stor/serahan?tab=selesai")
    check(ref in page.text_content(".rq-ledger"), "the Selesai tab lists the handed-over request")


def check_stock(before, after):
    for code, (_, issued) in LINES.items():
        check(after[code] == before[code] - issued, f"{code}: balance {before[code]} -> {after[code]} (issued {issued})")


def check_kewps8_rows(paper, after):
    check(paper.locator("thead tr").nth(1).locator("th").count() == 9, "KEW.PS-8 has the 9 columns")
    for code, (requested, issued) in LINES.items():
        cells = [cell.strip() for cell in paper.locator("tbody tr", has_text=code).locator("td").all_inner_texts()]
        expected = [code, STOCK[code]["name"], str(requested), COPY["kewps8.note.recommended"].replace("{qty}", str(issued)), str(after[code]),
                    str(issued), APPROVE_NOTE, str(issued), COPY["kewps8.note.receipt.qr"]]
        check(cells == expected, f"{code}: all 9 columns {cells}")
    blank = paper.locator("tbody tr.e")
    check(blank.count() == int(SETTINGS["kewps8_rows"]) - len(LINES) and not blank.first.inner_text().strip(), "remaining rows are blank")


def check_kewps8_signatures(paper):
    people = [("applicant", ACTOR["pemohon"], "kewps8.sig.applicant.cap"), ("approver", ACTOR["pelulus"], "kewps8.sig.approver.cap"), ("receiver", RECEIVER, "kewps8.sig.receiver.cap.qr")]
    blocks = paper.locator("tfoot tr").nth(1).locator("td")
    check(blocks.count() == len(people), "KEW.PS-8 has the 3 signature blocks")
    for index, (key, person, caption) in enumerate(people):
        block = blocks.nth(index)
        name, title, date = [value.strip() for value in block.locator(".skv > :not(.k)").all_inner_texts()]
        check(name == person["name"] and title == person["title"], f"{key}: {name} / {title}")
        check(date.startswith(TODAY), f"{key}: dated {date}")
        check(block.locator(".cap").inner_text().strip() == COPY[caption], f"{key}: caption {COPY[caption]}")


def check_kewps8(page, app, request_id, ref, after):
    visit(page, app, f"/dokumen/kewps8/{request_id}")
    paper = page.locator(".paper")
    check(ref in paper.inner_text() and SETTINGS["kewps8_code"] in paper.inner_text(), f"KEW.PS-8 of {ref}")
    check_kewps8_rows(paper, after)
    check_kewps8_signatures(paper)
    shot(page, "journey-kewps8")
    pages, size = printed_pages(page)
    check(pages == 1 and size == [842, 595], f"prints on {pages} page, {size} pt = A4 landscape")


def check_audit(app, ref):
    rows = sql(app, f"SELECT a.action, u.name FROM audit_log a JOIN users u ON u.id = a.actor_id WHERE a.action LIKE '%{ref}%' ORDER BY a.id")
    steps = [("pemohon", COPY["audit.submit"].replace("{ref}", ref))]
    steps += [(role, COPY["audit.status"].replace("{ref}", ref).replace("{status}", STATUS[status])) for role, status in
              (("stor", "menunggu_kelulusan"), ("pelulus", "diluluskan"), ("stor", "sedia_diambil"), ("stor", "selesai"))]
    expected = [{"action": action, "name": ACTOR[role]["name"]} for role, action in steps]
    check(rows == expected, f"audit_log has one entry per step, by the right officer ({len(rows)} entries)")


def role_paths():
    """role -> its own URL prefixes, straight from the nav seed (path plus the extra `also` prefixes)."""
    paths = {}
    for entry in NAV:
        paths.setdefault(entry["role"], []).extend([entry["path"], *entry.get("also", "").split()])
    return paths


def check_fences(page, app, request_id):
    paths = role_paths()
    for role in SEED["roles"]:
        demo_login(page, app, role)
        foreign = [path for other, owned in paths.items() if other != role for path in owned]
        refused = [path for path in foreign if page.request.get(app.url(path), max_redirects=0).status == 403]
        check(refused == foreign, f"{role}: 403 on all {len(foreign)} URLs of the other roles")
    demo_login(page, app, "pemohon")
    token = {"_csrf": form_token(page)}
    posts = [f"/stor/permohonan/{PENDING_ID}/review", f"/kelulusan/{PENDING_ID}/approve", "/stor/serahan/sahkan", "/admin/teks", "/stor/inventori/1/baki"]
    statuses = [page.request.post(app.url(path), form=token, max_redirects=0).status for path in posts]
    check(statuses == [403] * len(posts), f"pemohon with a valid form token: POST to other roles' actions -> {statuses}")
    check(status_of(app, PENDING_ID) == "menunggu_semakan_stor" and status_of(app, request_id) == "selesai", "refused POSTs changed nothing")


def check_csrf(page, app):
    page.context.clear_cookies()
    signed_out = page.request.post(app.url("/login/demo/1"), form={}, max_redirects=0)
    check(signed_out.status == 403, "signed out: POST /login/demo/1 without form token -> 403")
    attempts = [
        ("pemohon", "/troli/tambah", {"item": "1", "qty": "9"}),
        ("stor", f"/stor/permohonan/{PENDING_ID}/review", {"note": "tanpa token"}),
        ("stor", "/stor/serahan/sahkan", {"token": "QR-MPS-2026-002-VERIFIED", "name": "Tanpa Token"}),
        ("admin", "/admin/teks", {"key": "auth.lede", "text": "tanpa token"}),
    ]
    for role, path, form in attempts:
        demo_login(page, app, role)
        without = page.request.post(app.url(path), form=form, max_redirects=0)
        forged = page.request.post(app.url(path), form={**form, "_csrf": "0" * 64}, max_redirects=0)
        check(without.status == 403 and forged.status == 403, f"{role}: POST {path} without / with a forged form token -> 403, 403")
    untouched = sql(app, "SELECT (SELECT COUNT(*) FROM carts) AS carts, (SELECT status FROM requests WHERE id = 5) AS ready, (SELECT text FROM ui_text WHERE key = 'auth.lede') AS lede")[0]
    check(untouched["carts"] == 0 and untouched["ready"] == "sedia_diambil" and untouched["lede"] != "tanpa token" and status_of(app, PENDING_ID) == "menunggu_semakan_stor",
          "refused POSTs wrote nothing (cart, request statuses, ui_text)")


def test_journey():
    with GoCartApp("journey", PORT) as app, sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_context(viewport=VIEWPORT).new_page()
        before = balances(app)
        request_id, ref = pemohon_submits(page, app)
        stor_reviews(page, app, request_id)
        pelulus_approves(page, app, request_id)
        token = stor_prepares(page, app, request_id, ref)
        check(balances(app) == before, "stock is untouched until receipt")
        stor_hands_over(page, app, request_id, ref, token)
        after = balances(app)
        check_stock(before, after)
        check_kewps8(page, app, request_id, ref, after)
        check_audit(app, ref)
        check_fences(page, app, request_id)
        check_csrf(page, app)
        browser.close()
    print("JOURNEY PASSED")


if __name__ == "__main__":
    test_journey()
