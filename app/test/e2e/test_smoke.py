"""Foundation smoke test: fresh state -> migrate -> seed -> dev server -> every role can sign in and is fenced in.

Run: env -u PYTHONPATH ../tools/.venv/bin/python test/e2e/test_smoke.py   (from app/, or `npm run e2e`)
"""
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness import GoCartApp, MISSING_MARK, check, demo_login, path_of, seed_json, shot  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 8795
VIEWPORT = {"width": 1280, "height": 900}


def role_homes():
    """role -> first nav path, straight from the seed files the app is driven by."""
    homes = {}
    for entry in seed_json("nav.json"):
        homes.setdefault(entry["role"], entry["path"])
    return homes


def check_login_page(page, app):
    response = page.goto(app.url("/"))
    check(response.status == 200, "GET / -> 200 login page")
    check(page.locator('form[action="/login"] input[name="staff_no"]').count() == 1, "login form has No. Pekerja field")
    demo_users = [user for user in seed_json("seed.json")["users"] if user.get("demo")]
    check(page.locator("button.qcard").count() == len(demo_users), f"{len(demo_users)} demo quick-login cards from the users table")
    check(MISSING_MARK not in page.content(), "login page has no missing copy keys")
    primary = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--dakwat').trim()")
    check(primary.upper() == "#B71C1C", f"theme primary is crimson ({primary})")
    shot(page, "01-login")


def check_role(page, app, role, home, foreign):
    demo_login(page, app, role)
    check(path_of(page) == home, f"{role}: demo login lands on {home}")
    response = page.goto(app.url(home))
    check(response.status == 200, f"{role}: {home} -> 200")
    check(page.locator(".masthead .usercard .nm").count() == 1 and page.locator("a.itab.is-active").count() == 1, f"{role}: shell with user card and active tab")
    check(MISSING_MARK not in page.content(), f"{role}: no missing copy keys")
    shot(page, f"shell-{role}")
    response = page.goto(app.url(foreign))
    check(response.status == 403, f"{role}: {foreign} (another role's page) -> 403")
    page.locator("button.logout").click()
    page.wait_for_load_state("load")
    check(path_of(page) == "/" and page.locator('form[action="/login"]').count() == 1, f"{role}: logout returns to the login page")
    response = page.goto(app.url(home))
    check(path_of(page) == "/", f"{role}: {home} after logout redirects to login")


def check_password_login(page, app):
    staff_no = seed_json("seed.json")["users"][0]["staff_no"]
    password = secrets.token_urlsafe(12)
    app.run("node", "scripts/create-user.mjs", staff_no, extra_env={"GOCART_PASSWORD": password})
    page.goto(app.url("/"))
    page.fill('input[name="staff_no"]', staff_no)
    page.fill('input[name="password"]', "salah-" + password)
    with page.expect_response(lambda r: r.url.endswith("/login")) as wrong:
        page.click('form[action="/login"] button[type="submit"]')
    check(wrong.value.status == 401 and page.locator(".form-error").count() == 1, "wrong password -> 401 with an error message")
    page.fill('input[name="staff_no"]', staff_no)
    page.fill('input[name="password"]', password)
    page.click('form[action="/login"] button[type="submit"]')
    page.wait_for_load_state("load")
    check(path_of(page) == role_homes()["pemohon"], "real password login (PBKDF2) lands on the role page")


def test_smoke():
    homes = role_homes()
    roles = seed_json("seed.json")["roles"]
    with GoCartApp("smoke", PORT) as app, sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_context(viewport=VIEWPORT).new_page()
        check_login_page(page, app)
        for index, role in enumerate(roles):
            check_role(page, app, role, homes[role], homes[roles[(index + 1) % len(roles)]])
        check_password_login(page, app)
        media = page.request.get(app.url("/media/stok/STK-017.svg"))
        check(media.status == 200 and media.headers["content-type"] == "image/svg+xml", "R2 media streams with its stored content-type")
        browser.close()
    print("SMOKE PASSED")


if __name__ == "__main__":
    test_smoke()
