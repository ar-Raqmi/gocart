"""Visual pass: screenshots every role page at 1280 px wide (--width N for another width) on a fresh state, optionally diffing against a baseline.

    python test/e2e/visual.py                      -> writes test/e2e/shots/visual/<name>.png
    python test/e2e/visual.py --out DIR            -> writes DIR/<name>.png
    python test/e2e/visual.py --compare BASELINE   -> also prints a per-page pixel diff against BASELINE/<name>.png

Text nodes carrying today's date (events and audit rows written by this very run) are blanked before each
screenshot, so two runs of the same code are pixel-identical. Not part of `npm run e2e`: it asserts nothing about
behaviour, it is the tool for proving a CSS change moved no pixels it should not have.
"""
import argparse
import datetime
import sys
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

from harness import SHOTS, GoCartApp, demo_login, submit_cart

WIDTH = 1280
PORT = 8794
READY_TOKEN = "QR-MPS-2026-002-VERIFIED"
# (role, name, path): seeded requests 1 + 2 belong to the first pemohon demo user, 3 waits for stor review.
PAGES = [
    ("pemohon", "pemohon-katalog", "/katalog"), ("pemohon", "pemohon-troli-kosong", "/troli"),
    ("pemohon", "pemohon-permohonan", "/permohonan"), ("pemohon", "pemohon-detail-selesai", "/permohonan/1"),
    ("pemohon", "pemohon-detail-sedia", "/permohonan/2"), ("pemohon", "kewps8-selesai", "/dokumen/kewps8/1"),
    ("stor", "stor-home", "/stor"), ("stor", "stor-serahan", "/stor/serahan"), ("stor", "stor-inventori", "/stor/inventori"),
    ("stor", "stor-stok-baru", "/stor/inventori/baru"), ("stor", "stor-semak", "/stor/permohonan/3"),
    ("stor", "stor-lihat-sedia", "/stor/permohonan/2"), ("stor", "stor-lihat-selesai", "/stor/permohonan/1"),
    ("pelulus", "pelulus-kelulusan", "/kelulusan"), ("pelulus", "pelulus-lihat", "/kelulusan/1"),
    ("stor", "stor-serah", "/stor/serahan?tab=serah"), ("stor", "stor-imbas", "/stor/serahan/imbas"),
    ("stor", "stor-imbas-token", f"/stor/serahan/imbas?token={READY_TOKEN}"), ("stor", "stor-selesai", "/stor/serahan/selesai/6"),
    ("admin", "admin-dashboard", "/admin"), ("admin", "admin-permohonan", "/admin/permohonan"),
    ("admin", "admin-permohonan-1", "/admin/permohonan/1"), ("admin", "admin-audit", "/admin/audit"),
    ("admin", "admin-tetapan", "/admin/tetapan"), ("admin", "admin-teks", "/admin/teks"), ("admin", "admin-tema", "/admin/tema"),
    ("admin", "admin-stok", "/admin/data/stok"), ("admin", "admin-stok-1", "/admin/data/stok/1"),
    ("admin", "admin-pengguna-1", "/admin/data/pengguna/1"), ("admin", "admin-stok-padam", "/admin/data/stok/1/padam"),
    ("admin", "admin-garis-dasar", "/admin/data/garis-dasar"), ("admin", "admin-navigasi", "/admin/data/navigasi"),
]
BLANK_TODAY = """(stamps) => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (stamps.some((stamp) => node.textContent.includes(stamp))) node.textContent = "-";
  }
}"""


def snap(page, out, name):
    today = datetime.date.today()
    page.wait_for_load_state("networkidle")
    page.evaluate("document.fonts.ready")
    page.evaluate(BLANK_TODAY, [today.isoformat(), today.strftime("%d/%m/%Y")])
    page.screenshot(path=str(out / f"{name}.png"), full_page=True)


def mutated_pages(page, app, out):
    """Pages that only exist mid-workflow: a filled cart, the Pelulus decision and the Stor issue form."""
    demo_login(page, app, "pemohon")
    page.goto(app.url("/katalog"))
    submit_cart(page, page.locator("form.kat-add").first)
    page.goto(app.url("/troli"))
    snap(page, out, "pemohon-troli")
    demo_login(page, app, "stor")
    page.goto(app.url("/stor/permohonan/3"))
    page.locator('button[data-action="review"]').click()
    demo_login(page, app, "pelulus")
    page.goto(app.url("/kelulusan/3"))
    snap(page, out, "pelulus-putuskan")
    page.locator('button[data-action="approve"]').click()
    demo_login(page, app, "stor")
    page.goto(app.url("/stor/permohonan/3"))
    snap(page, out, "stor-keluarkan")


def capture(out, width=WIDTH):
    out.mkdir(parents=True, exist_ok=True)
    with GoCartApp("visual", PORT) as app, sync_playwright() as play:
        browser = play.chromium.launch()
        page = browser.new_page(viewport={"width": width, "height": 900})
        page.goto(app.url("/"))
        snap(page, out, "login")
        role = None
        for wanted, name, path in PAGES:
            if wanted != role:
                demo_login(page, app, wanted)
                role = wanted
            response = page.goto(app.url(path))
            if response.status != 200 or response.url != app.url(path):
                raise RuntimeError(f"{name}: {path} -> {response.status} {response.url}")
            snap(page, out, name)
        mutated_pages(page, app, out)
        browser.close()


def changed_pixels(before, after):
    """(changed pixel count, bounding box) of two images; a size change counts every pixel of the larger canvas."""
    if before.size != after.size:
        width, height = max(before.width, after.width), max(before.height, after.height)
        return width * height, f"size {before.size} -> {after.size}"
    diff = ImageChops.difference(before.convert("RGB"), after.convert("RGB"))
    box = diff.getbbox()
    if not box:
        return 0, ""
    count = sum(diff.crop(box).convert("L").point(lambda value: 255 if value else 0).histogram()[1:])
    return count, f"box {box}"


def compare(baseline, out):
    names = sorted(path.name for path in out.glob("*.png"))
    changed = 0
    for name in names:
        if not (baseline / name).exists():
            print(f"NEW   {name}")
            continue
        count, where = changed_pixels(Image.open(baseline / name), Image.open(out / name))
        changed += bool(count)
        print(f"{'DIFF ' if count else 'SAME '} {name} {count or ''} {where}".rstrip())
    print(f"visual: {len(names)} pages, {changed} differ from {baseline}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=SHOTS / "visual")
    parser.add_argument("--compare", type=Path)
    parser.add_argument("--width", type=int, default=WIDTH, help=f"viewport width in px (default {WIDTH})")
    parser.add_argument("--no-capture", action="store_true", help="only diff two existing directories")
    args = parser.parse_args()
    if not args.no_capture:
        capture(args.out, args.width)
        print(f"visual: wrote {len(list(args.out.glob('*.png')))} screenshots to {args.out}")
    if args.compare:
        compare(args.compare, args.out)


if __name__ == "__main__":
    sys.exit(main())
