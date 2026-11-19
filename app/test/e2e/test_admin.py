"""Admin panel e2e: fresh state -> admin edits text, theme, ref format, stock (with photo) and users; every change shows
up on the pages that read it. Also: role fence, CSRF token, KPI dashboard, no missing copy keys on any admin page.

Run: env -u PYTHONPATH ../tools/.venv/bin/python test/e2e/test_admin.py   (from app/, or `npm run e2e`)
"""
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness import APP_DIR, GoCartApp, MISSING_MARK, check, demo_login, seed_json, shot, submit_cart  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 8798
VIEWPORT = {"width": 1280, "height": 900}
NEW_LEDE = "Portal ujian pentadbir: teks ini disunting melalui panel admin."
NEW_DAKWAT = "#1565C0"
REF_FORMAT = "GC/{tahun}/{bil:4}"
PHOTO = APP_DIR / "seed" / "media" / "stok" / "STK-005.png"
TABLE_SLUGS = ["jabatan", "kategori", "pengguna", "stok", "status", "langkah", "peralihan", "peranan", "navigasi", "kpi", "garis-dasar"]


def logout(page):
    page.locator("button.logout").click()
    page.wait_for_load_state("load")


def admin_login(page, app):
    demo_login(page, app, "admin")
    check(page.url.endswith("/admin"), "admin demo login lands on /admin")


def check_fence(page, app):
    demo_login(page, app, "pemohon")
    response = page.goto(app.url("/admin"))
    check(response.status == 403, "pemohon: GET /admin -> 403")
    response = page.goto(app.url("/admin/data/pengguna"))
    check(response.status == 403, "pemohon: GET /admin/data/pengguna -> 403")
    logout(page)


def check_dashboard(page, app):
    response = page.goto(app.url("/admin"))
    check(response.status == 200, "GET /admin -> 200")
    check(page.locator(".kpis .kpi").count() == len(seed_json("seed.json")["kpis"]), "one KPI card per kpis row")
    check(page.locator(".kban .rm").count() == 0, "no development cost banner")
    check(not any(label.strip()[:2] in {"1.", "2.", "3.", "4.", "5."} for label in page.locator(".kpi .micro:first-child").all_inner_texts()), "KPI cards carry no 1-5 numbering")
    check(page.locator("svg.ad-chart rect.b-man").count() >= 3 and page.locator("svg.ad-chart rect.b-go").count() >= 1, "manual vs GoCart bars drawn")
    check(page.locator(".donut .dleg > div").count() == len(seed_json("seed.json")["statuses"]), "status legend lists every status")
    check(page.locator(".audit .log .e").count() >= 1, "recent audit log rendered")
    check(MISSING_MARK not in page.content(), "dashboard has no missing copy keys")
    shot(page, "admin-dashboard")


def check_stage_spans(page, app):
    """stage_baselines.from_action/to_action drive the measured bars: clearing a span removes that stage's bar."""
    unmeasured = page.locator("svg.ad-chart .v-na").count()
    page.goto(app.url("/admin/data/garis-dasar/pengeluaran"))
    span = [page.locator(f'select[name="{name}"]').input_value() for name in ("from_action", "to_action")]
    check(span == ["approve", "receive"], f"pengeluaran is measured between {span} (seeded data, not code)")
    for value in ("", "receive"):
        page.goto(app.url("/admin/data/garis-dasar/pengeluaran"))
        page.locator('select[name="to_action"]').select_option(value)
        page.locator("form.ad-grid button[type=submit]").first.click()
        page.wait_for_load_state("load")
        page.goto(app.url("/admin"))
        expected = unmeasured + (0 if value else 1)
        check(page.locator("svg.ad-chart .v-na").count() == expected, f"to_action={value or '(none)'} -> {expected} stage(s) without a measured bar")
    assets = [page.request.get(app.url(path)).status for path in ("/assets/admin.css", "/assets/admin.js", "/assets/pages.css")]
    check(assets == [200, 200, 200] and "<style>.kban" not in page.content(), "admin + page CSS are static files under /assets")


def check_all_pages(page, app):
    paths = ["/admin/permohonan", "/admin/permohonan/1", "/admin/audit", "/admin/tetapan", "/admin/teks", "/admin/tema"]
    paths += [f"/admin/data/{slug}" for slug in TABLE_SLUGS] + [f"/admin/data/{slug}/baru" for slug in TABLE_SLUGS if slug != "peranan"]
    paths += ["/admin/data/pengguna/1", "/admin/data/stok/1", "/admin/data/status/ditolak", "/admin/data/peralihan/1", "/admin/data/kpi/masa_proses"]
    bad = []
    for path in paths:
        response = page.goto(app.url(path))
        if response.status != 200 or MISSING_MARK in page.content():
            bad.append(f"{path} ({response.status})")
    check(not bad, f"{len(paths)} admin pages -> 200 with no missing copy keys {bad}")


def check_csrf(page, app):
    response = page.request.post(app.url("/admin/teks"), form={"key": "auth.lede", "text": "csrf"}, max_redirects=0)
    check(response.status == 403, "admin POST without form token -> 403")
    page.goto(app.url("/admin/tetapan"))
    forms = page.locator('form[method="post"]').count()
    check(forms > 1 and page.locator('form[method="post"] > input[name="_csrf"]').count() == forms, f"all {forms} POST forms of the page carry the form token")


def check_ui_text(page, app):
    page.goto(app.url("/admin/teks?q=auth.lede"))
    row = page.locator('tr[id="k-auth.lede"]')
    check(row.count() == 1, "ui_text search finds auth.lede")
    row.locator("textarea[name=text]").fill(NEW_LEDE)
    row.locator("button[type=submit]").click()
    page.wait_for_load_state("load")
    check(page.locator(".flash-ok").count() == 1, "ui_text save confirmed")


def check_theme(page, app):
    page.goto(app.url("/admin/tema"))
    page.locator('input[name="tok:dakwat"]').fill(NEW_DAKWAT)
    shot(page, "admin-theme")
    page.locator("form.ad-form button[type=submit]").click()
    page.wait_for_load_state("load")
    check(page.locator(".flash-ok").count() == 1, "theme save confirmed")
    page.goto(app.url("/admin/tema"))
    page.locator('input[name="tok:dakwat"]').fill("merah")
    page.locator("form.ad-form").evaluate("form => { form.noValidate = true; }")  # the server must refuse it too
    page.locator("form.ad-form button[type=submit]").click()
    page.wait_for_load_state("load")
    check(page.locator(".field-error").count() >= 1, "invalid colour re-renders the form with a field error")


def check_ref_format(page, app):
    page.goto(app.url("/admin/tetapan"))
    page.locator('input[name="ref_format"]').fill(REF_FORMAT)
    page.locator("form.ad-form button[type=submit]").click()
    page.wait_for_load_state("load")
    year = datetime.now(timezone(timedelta(hours=8))).year
    expected = f"GC/{year}/0001"
    preview = page.locator('output[data-preview-of="ref_format"]').inner_text().strip()
    check(preview == expected, f"settings preview shows next ref {preview}")
    shot(page, "admin-settings")
    return expected


def check_stock_with_photo(page, app):
    page.goto(app.url("/admin/data/stok/baru"))
    page.locator("form.ad-grid button[type=submit]").first.click()
    page.wait_for_load_state("load")
    check(page.locator(".field-error").count() >= 2, "empty stock form -> field errors re-rendered")
    page.locator('input[name="code"]').fill("STK-099")
    page.locator('input[name="name"]').fill("Pemadam Ujian Admin")
    page.locator('select[name="category_id"]').select_option(index=2)
    page.locator('input[name="unit"]').fill("Unit")
    page.locator('input[name="unit_price_sen"]').fill("1.50")
    page.locator('input[name="balance"]').fill("40")
    page.locator('input[name="min_level"]').fill("5")
    page.locator('input[name="warn_level"]').fill("10")
    page.locator('input[name="image_key"]').set_input_files(str(PHOTO))
    shot(page, "admin-edit-form")
    page.locator("form.ad-grid button[type=submit]").first.click()
    page.wait_for_load_state("load")
    row = page.locator("table.ad-list tr", has_text="STK-099")
    check(row.count() == 1 and "RM 1.50" in row.inner_text(), "new stock item listed with price RM 1.50 (stored as sen)")
    src = row.locator("img.ad-thumb").get_attribute("src")
    check(bool(src) and re.match(r"^/media/stok/STK-099-[0-9a-f]+\.png$", src), f"photo stored in R2 ({src})")
    image = page.request.get(app.url(src))
    check(image.status == 200 and image.headers["content-type"] == "image/png", "photo served from /media with image/png")
    shot(page, "admin-list-stok")
    return src


def check_password_reset(page, app):
    user_id = next(i + 1 for i, user in enumerate(seed_json("seed.json")["users"]) if user["role"] == "stor")
    page.goto(app.url(f"/admin/data/pengguna/{user_id}"))
    page.locator('input[name="password"]').fill("short")
    page.locator('input[name="confirm"]').fill("short")
    page.locator('form[action$="/kata-laluan"] button[type=submit]').evaluate("b => b.form.noValidate = true")
    page.locator('form[action$="/kata-laluan"] button[type=submit]').click()
    page.wait_for_load_state("load")
    check(page.locator(".ad-panel .field-error").count() == 1, "short password refused with a field error")
    page.locator('input[name="password"]').fill("Stor-Ujian-2026")
    page.locator('input[name="confirm"]').fill("Stor-Ujian-2026")
    page.locator('form[action$="/kata-laluan"] button[type=submit]').click()
    page.wait_for_load_state("load")
    check(page.locator(".flash-ok").count() == 1, "password set by admin")
    return seed_json("seed.json")["users"][user_id - 1]["staff_no"]


def deactivate_demo_user(page, app):
    users = seed_json("seed.json")["users"]
    target = next(i for i, user in enumerate(users) if user.get("demo") and user["role"] == "pelulus")
    page.goto(app.url(f"/admin/data/pengguna/{target + 1}/padam"))
    page.locator("form[action$='/padam'] button[type=submit]").click()
    page.wait_for_load_state("load")
    check(page.locator(".flash-ok").count() == 1, f"deactivated {users[target]['name']}")
    return users[target]["name"]


def check_audit(page, app):
    page.goto(app.url("/admin/audit?q=Pentadbir"))
    entries = page.locator(".log .e").count()
    check(entries >= 5, f"audit log records the admin writes ({entries} entries)")
    check(MISSING_MARK not in page.content(), "audit page has no missing copy keys")


def check_public_effects(page, app, removed_name, staff_no):
    response = page.goto(app.url("/"))
    check(NEW_LEDE in page.content(), "edited ui_text auth.lede visible on the login page")
    check(f"--dakwat:{NEW_DAKWAT}" in page.content(), f"page CSS carries --dakwat:{NEW_DAKWAT}")
    primary = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--dakwat').trim()")
    check(primary.upper() == NEW_DAKWAT, f"computed --dakwat is {primary}")
    check(removed_name not in page.locator(".qcard").all_inner_texts().__str__(), "deactivated user's demo card is gone")
    check(response.status == 200 and MISSING_MARK not in page.content(), "login page has no missing copy keys")
    page.locator('input[name="staff_no"]').fill(staff_no)
    page.locator('input[name="password"]').fill("Stor-Ujian-2026")
    page.locator('form[action="/login"] button[type=submit]').click()
    page.wait_for_load_state("load")
    check(page.locator(".masthead .usercard").count() == 1, f"{staff_no} signs in with the admin-set password")
    logout(page)


def submit_request(page, app, photo_src):
    demo_login(page, app, "pemohon")
    page.goto(app.url("/katalog?q=STK-099"))
    check(page.locator(f'img[src="{photo_src}"]').count() == 1, "new stock item shows in /katalog with its photo")
    submit_cart(page, page.locator("form.kat-add").first)
    page.goto(app.url("/troli"))
    page.locator('textarea[name="purpose"]').fill("Ujian format nombor rujukan oleh pentadbir")
    page.locator('button[form="troli-hantar"]').click()
    page.wait_for_load_state("load")
    logout(page)


def run():
    with GoCartApp("admin", PORT) as app, sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport=VIEWPORT)
        check_fence(page, app)
        admin_login(page, app)
        check_dashboard(page, app)
        check_stage_spans(page, app)
        check_all_pages(page, app)
        check_csrf(page, app)
        check_ui_text(page, app)
        check_theme(page, app)
        expected_ref = check_ref_format(page, app)
        photo_src = check_stock_with_photo(page, app)
        staff_no = check_password_reset(page, app)
        removed = deactivate_demo_user(page, app)
        check_audit(page, app)
        logout(page)
        check_public_effects(page, app, removed, staff_no)
        submit_request(page, app, photo_src)
        admin_login(page, app)
        page.goto(app.url("/admin/permohonan"))
        refs = page.locator("a.ref").all_inner_texts()
        check(expected_ref in refs, f"next submitted request is numbered {expected_ref} (ref_format edited in admin)")
        shot(page, "admin-requests")
        browser.close()
    print("test_admin: all checks passed")


if __name__ == "__main__":
    run()
