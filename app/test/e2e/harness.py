"""Shared e2e harness: a fresh local state dir, migrated + seeded, served by `wrangler pages dev`.

Usage (see test_smoke.py):
    with GoCartApp("smoke", port=8795) as app:
        page.goto(app.url("/"))
Each test file passes its own name/port so parallel runs never share state.
"""
import json
import os
import re
import shutil
import signal
import subprocess
import time
import urllib.request
from pathlib import Path

APP_DIR = Path(__file__).resolve().parents[2]
SHOTS = APP_DIR / "test" / "e2e" / "shots"
PAGE_SIZE = 10  # src/core/paging.ts
START_TIMEOUT_S = 90
MISSING_MARK = "\u27e6"
CSRF_FIELD = "_csrf"


def check(condition, message):
    """One asserted fact of a run: prints it when true, stops the run when false."""
    if not condition:
        raise AssertionError(message)
    print(f"  ok  {message}")


def seed_json(*parts):
    return json.loads((APP_DIR / "seed").joinpath(*parts).read_text(encoding="utf-8"))


class GoCartApp:
    def __init__(self, name, port):
        self.port = port
        self.state = f".wrangler/state-e2e-{name}"
        self.env = {**os.environ, "GOCART_PERSIST_TO": self.state, "PORT": str(port)}
        self.server = None
        self.log = APP_DIR / ".wrangler" / f"e2e-{name}.log"

    def url(self, path="/"):
        return f"http://127.0.0.1:{self.port}{path}"

    def run(self, *command, extra_env=None):
        """Runs a command in app/ against this state dir; raises with its output on failure."""
        done = subprocess.run(command, cwd=APP_DIR, env={**self.env, **(extra_env or {})}, capture_output=True, text=True)
        if done.returncode != 0:
            raise RuntimeError(f"{' '.join(command)} failed:\n{done.stdout}\n{done.stderr}")
        return done.stdout

    def __enter__(self):
        shutil.rmtree(APP_DIR / self.state, ignore_errors=True)
        self.run("npm", "run", "-s", "db:migrate")
        self.run("npm", "run", "-s", "seed")
        self.log.parent.mkdir(parents=True, exist_ok=True)
        self.server = subprocess.Popen(["npm", "run", "-s", "dev"], cwd=APP_DIR, env=self.env, stdout=self.log.open("w"),
                                       stderr=subprocess.STDOUT, start_new_session=True)
        self._wait_ready()
        return self

    def _wait_ready(self):
        deadline = time.time() + START_TIMEOUT_S
        while time.time() < deadline:
            if self.server.poll() is not None:
                raise RuntimeError(f"dev server exited early:\n{self.log.read_text()}")
            try:
                with urllib.request.urlopen(self.url("/"), timeout=2) as response:
                    if response.status == 200:
                        return
            except OSError:
                time.sleep(0.5)
        raise RuntimeError(f"dev server not ready after {START_TIMEOUT_S}s:\n{self.log.read_text()}")

    def __exit__(self, *_exc):
        if self.server and self.server.poll() is None:
            os.killpg(self.server.pid, signal.SIGTERM)
            self.server.wait(timeout=20)


def demo_login(page, app, role):
    """Clicks the first quick-login card of `role` on the login page (dropping any earlier session first)."""
    page.context.clear_cookies()
    page.goto(app.url("/"))
    page.locator(f'button.qcard[data-role="{role}"]').first.click()
    page.wait_for_load_state("load")


def cart_change(page, act):
    """Runs `act` (a click or key press that changes the cart). app.js saves it with fetch and no page load, so this waits
    for the server's JSON answer and for the toast that shows it; by then every badge on the page is updated."""
    with page.expect_response(lambda r: r.request.method == "POST" and "/troli/" in r.url) as answer:
        act()
    message = answer.value.json()["message"]
    page.locator("[data-toasts] .toast", has_text=message).last.wait_for()
    return answer.value


def submit_cart(page, form):
    """Submits a cart form (katalog plate or troli line) through app.js; see cart_change()."""
    return cart_change(page, lambda: form.locator("button[type=submit]").first.click())


def path_of(page):
    return "/" + page.url.split("/", 3)[3].split("?")[0]


def shot(page, name):
    SHOTS.mkdir(parents=True, exist_ok=True)
    target = SHOTS / f"{name}.png"
    page.screenshot(path=str(target), full_page=True)
    return target


def sql(app, query):
    """Reads the dev server's local D1 directly, for facts no page shows (balances, audit rows)."""
    out = app.run("npx", "wrangler", "d1", "execute", "gocart-db", "--local", "--persist-to", app.state, "--json", "--command", query)
    return json.loads(out[out.index("["):])[0]["results"]


def form_token(page):
    """The CSRF token of the page currently shown (every POST form carries the same one)."""
    return page.locator(f'input[name="{CSRF_FIELD}"]').first.get_attribute("value")


def pdf_pages(data):
    """(page count, [width, height] in pt of the first MediaBox) of a PDF Chromium printed."""
    box = re.search(rb"/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]", data)
    return len(re.findall(rb"/Type\s*/Page(?![s\w])", data)), [round(float(v)) for v in box.groups()] if box else None


def printed_pages(page):
    """Prints the current page the way the browser would (print CSS, @page size) and measures the PDF."""
    page.emulate_media(media="print")
    result = pdf_pages(page.pdf(prefer_css_page_size=True, print_background=True))
    page.emulate_media(media="screen")
    return result
