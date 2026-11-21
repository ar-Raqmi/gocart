"""Build app/seed/seed.json (canonical mock data) from the two prototypes' sample data.

Merge decisions (ar-Raqmi, 15 Nov 2026: GoCart naming, GOCART/MPS/{tahun}/{bil}, both prototypes' people and items):
- Items: prototype A's 15 codes kept. B items that are the same product enrich A's row (colour, spec, price);
  B-only products get the next free codes. Balances come from A (A owns the inventory screen).
- Requests: A's GOCART/MPS/2026/001-003 kept; B's BPSI/MPS/2026/001-003 renumbered 004-006 (old number kept in
  `legacy_ref`).
- Statuses/steps: Kertas Kerja-aligned merge; step titles from prototype B's 6-step tracker.
Run: python3 app/seed/build_seed.py   (stdlib only)
"""
import json
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
CUTOUTS = REPO / "assets" / "cutout"

A_ITEMS = [  # code, name, unit, balance, category
    ("STK-001", "Kertas A4 80gsm Putih", "Rim", 150, "Kertas"),
    ("STK-002", "Kertas A3 80gsm Putih", "Rim", 12, "Kertas"),
    ("STK-003", "Pen Ballpoint 0.7mm (Hitam)", "Kotak", 65, "Alat Tulis"),
    ("STK-004", "Pen Ballpoint 0.7mm (Biru)", "Kotak", 80, "Alat Tulis"),
    ("STK-005", "Pen Gel 0.5mm (Merah)", "Kotak", 30, "Alat Tulis"),
    ("STK-006", "Fail Lever Arch Putih 2-Inch", "Unit", 95, "Fail & Folder"),
    ("STK-007", "Fail Poket Plastik Clear Holder", "Pak", 50, "Fail & Folder"),
    ("STK-008", "Stapler Heavy Duty No.10", "Buah", 20, "Peralatan Pejabat"),
    ("STK-009", "Dawai Kokot (Staple Bullet) No.10", "Kotak", 110, "Peralatan Pejabat"),
    ("STK-010", "Sampul Surat C4 Rasmi MPS (Berlogo)", "Pak", 75, "Sampul & Surat"),
    ("STK-011", "Sampul Surat DL Putih (Window)", "Pak", 90, "Sampul & Surat"),
    ("STK-012", "Penyepit Kertas (Paper Clip 33mm)", "Kotak", 85, "Peralatan Pejabat"),
    ("STK-013", "Sticky Notes 3x3 Kuning", "Pak", 60, "Alat Tulis"),
    ("STK-014", "Pembaris Keluli 30cm (12 Inch)", "Batang", 40, "Peralatan Pejabat"),
    ("STK-015", "Dakwat Cap Stamp Pad (Biru)", "Botol", 25, "Peralatan Pejabat"),
]
# B item -> (target code, merge?) ; B values: name, category, unit, colour, spec, balance, price
B_ITEMS = {
    "STK-001": ("STK-001", True, "Kertas A4 80gsm (Putih)", "Alat Tulis & Kertas", "Rim (500 Helai)", "Putih Bersih", "210mm x 297mm, 80gsm, Kualiti Tinggi", 145, 12.50, "A-STK-001.png"),
    "STK-002": ("STK-004", True, "Pen Ballpoint Biru 0.7mm", "Alat Tulis & Kertas", "Kotak (12 Batang)", "Biru", "Mata 0.7mm, Dakwat Kalis Air", 42, 8.40, "A-STK-004.png"),
    "STK-003": ("STK-016", False, "Fail Rimba (Arch Lever File)", "Pengurusan Fail", "Unit", "Hitam / Biru Gelap", "Tulang Belakang 3 Inci, Penutup Keras", 68, 6.90, "B-STK-003.png"),
    "STK-004": ("STK-017", False, "Rim Kertas Sijil (160gsm)", "Kertas Khas & Cetakan", "Pek (100 Helai)", "Krim / Ivory", "Saiz A4, 160gsm, Bertekstur Halus", 25, 18.00, "STK-017.svg"),
    "STK-005": ("STK-008", True, "Stapler Heavy Duty", "Peralatan Pejabat", "Unit", "Hitam / Kelabu Metalik", "Kapasiti sehingga 100 helai kertas", 14, 34.50, "A-STK-008.png"),
    "STK-006": ("STK-018", False, "Katrij Toner Pencetak Laser", "Aksesori ICT & Pencetak", "Unit", "Hitam", "Kapasiti 2,500 muka surat (HP/Canon)", 19, 185.00, "B-STK-006.png"),
}

DEPARTMENTS = ["Jabatan Khidmat Pengurusan", "Jabatan Perancangan Bandar", "Stor Utama MPS", "Unit Inovasi & IT MPS",
               "Bahagian Khidmat Pengurusan", "Stor Utama JKP MPS", "Jabatan Khidmat Pengurusan MPS", "Jabatan Perbendaharaan"]

USERS = [  # key, staff_no, name, title, department, role
    ("a_pemohon", "MPS-10482", "Ahmad Razali bin Hassan", "Penolong Pegawai Tadbir N29", "Jabatan Khidmat Pengurusan", "pemohon"),
    ("a_stor", "MPS-08831", "Khairul Anuar bin Zulkifli", "Pegawai Stor & Penyemak Stok N19", "Stor Utama MPS", "stor"),
    ("a_pelulus", "MPS-00219", "Datin Noraini binti Sulaiman", "Ketua Jabatan / Pengarah Khidmat Pengurusan", "Jabatan Khidmat Pengurusan", "pelulus"),
    ("a_admin", "MPS-ADM01", "Administrator KIK MPS", "Pegawai Analitis KIK 5.0", "Unit Inovasi & IT MPS", "admin"),
    ("a_siti_sarah", "MPS-11204", "Siti Sarah binti Mohamad", "Perancang Bandar J41", "Jabatan Perancangan Bandar", "pemohon"),
    ("b_pemohon", "MPS-1042", "Encik Ahmad Faizal", "Penolong Pegawai Tadbir (N29)", "Bahagian Khidmat Pengurusan", "pemohon"),
    ("b_stor", "MPS-0815", "Puan Norazlina", "Penolong Pegawai Tadbir Stor (N29)", "Stor Utama JKP MPS", "stor"),
    ("b_pelulus", "MPS-0309", "Tuan Haji Razak", "Ketua Jabatan Khidmat Pengurusan (N48)", "Jabatan Khidmat Pengurusan MPS", "pelulus"),
    ("b_siti_hajar", None, "Puan Siti Hajar", "Pembantu Tadbir (N19)", "Jabatan Perbendaharaan", "pemohon"),
]

STATUSES = [  # code, label, stamp_style, color_token, step_no, terminal
    ("menunggu_semakan_stor", "Menunggu Semakan Stor", "semakan", "st-semakan", 2, 0),
    ("menunggu_kelulusan", "Menunggu Kelulusan", "kelulusan", "st-kelulusan", 3, 0),
    ("diluluskan", "Diluluskan", "lulus", "st-lulus", 4, 0),
    ("dalam_proses", "Dalam Proses Pengeluaran", "proses", "st-proses", 4, 0),
    ("sedia_diambil", "Sedia Diambil", "sedia", "st-sedia", 5, 0),
    ("selesai", "Selesai", "selesai", "st-selesai", 6, 1),
    ("ditolak", "Ditolak", "tolak", "st-tolak", 3, 1),
]
STEPS = [(1, "Hantar Permohonan", "Pemohon", "pemohon"), (2, "Semak & Syor", "Pegawai Stor", "stor"),
         (3, "Kelulusan Rasmi", "Pegawai Pelulus", "pelulus"), (4, "Sedia Stok & QR", "Pegawai Stor", "stor"),
         (5, "Serah Stok", "Pegawai Stor", "stor"), (6, "Cetak KEW.PS-8", "Dokumen Rasmi", None)]
TRANSITIONS = [  # from, action, role, to, label_key, needs_note
    (None, "submit", "pemohon", "menunggu_semakan_stor", "act.submit", 0),
    ("menunggu_semakan_stor", "review", "stor", "menunggu_kelulusan", "act.review", 0),
    ("menunggu_semakan_stor", "reject", "stor", "ditolak", "act.reject", 1),
    ("menunggu_kelulusan", "approve", "pelulus", "diluluskan", "act.approve", 0),
    ("menunggu_kelulusan", "reject", "pelulus", "ditolak", "act.reject", 0),
    ("diluluskan", "mark_processing", "stor", "dalam_proses", "act.mark_processing", 0),
    ("diluluskan", "prepare", "stor", "sedia_diambil", "act.prepare", 0),
    ("dalam_proses", "prepare", "stor", "sedia_diambil", "act.prepare", 0),
    ("sedia_diambil", "receive", "stor", "selesai", "act.receive", 0),
    ("sedia_diambil", "receive", "pemohon", "selesai", "act.receive", 0),
]


def iso(date, time="09:00"):
    return f"{date}T{time}:00+08:00"


def b_time(text):
    """'12/11/2026, 09:15 PG' -> ISO (+08:00)."""
    d, t = text.split(", ")
    day, month, year = d.split("/")
    hm, period = t.split(" ")
    h, m = map(int, hm.split(":"))
    if period == "PTG" and h != 12:
        h += 12
    return iso(f"{year}-{month}-{day}", f"{h:02d}:{m:02d}")


def a_time(text):
    """'2026-10-22 10:15 AM' -> ISO."""
    d, hm, period = text.split(" ")
    h, m = map(int, hm.split(":"))
    if period == "PM" and h != 12:
        h += 12
    return iso(d, f"{h:02d}:{m:02d}")


def items():
    rows = {code: {"code": code, "name": name, "unit": unit, "balance": bal, "category": cat, "colour": "", "spec": "",
                   "unit_price_sen": None, "min_level": 10, "warn_level": 30, "image": f"A-{code}.png"}
            for code, name, unit, bal, cat in A_ITEMS}
    for target, merge, name, cat, unit, colour, spec, bal, price, image in B_ITEMS.values():
        extra = {"colour": colour, "spec": spec, "unit_price_sen": round(price * 100)}
        if merge:
            rows[target].update(extra)
        else:
            rows[target] = {"code": target, "name": name, "unit": unit, "balance": bal, "category": cat,
                            "min_level": 10, "warn_level": 30, "image": image, **extra}
    return list(rows.values())


def ev(status_from, status_to, action, actor, at, note=""):
    return {"from": status_from, "to": status_to, "action": action, "actor": actor, "at": at, "note": note}


def a_requests():
    return [
        {"ref_no": "GOCART/MPS/2026/001", "applicant": "a_pemohon", "purpose": "Persediaan Mesyuarat Penuh Ahli Majlis Bil. 10/2026",
         "status": "selesai", "created_at": iso("2026-10-22", "09:00"), "qr_token": "QR-GOCART-MPS-2026-001-MPS",
         "items": [("STK-001", 5, 5, 5, 5, 5), ("STK-004", 2, 2, 2, 2, 2), ("STK-010", 1, 1, 1, 1, 1)],
         "events": [ev(None, "menunggu_semakan_stor", "submit", "a_pemohon", iso("2026-10-22", "09:00")),
                    ev("menunggu_semakan_stor", "menunggu_kelulusan", "review", "a_stor", a_time("2026-10-22 10:15 AM"), "Baki fizikal mencukupi."),
                    ev("menunggu_kelulusan", "diluluskan", "approve", "a_pelulus", a_time("2026-10-22 11:30 AM"), "Diluluskan untuk mesyuarat."),
                    ev("diluluskan", "sedia_diambil", "prepare", "a_stor", a_time("2026-10-22 02:15 PM"), "Diserahkan di kaunter."),
                    ev("sedia_diambil", "selesai", "receive", "a_pemohon", a_time("2026-10-22 02:15 PM"))]},
        {"ref_no": "GOCART/MPS/2026/002", "applicant": "a_pemohon", "purpose": "Keperluan bekalan bulanan Bahagian Pentadbiran",
         "status": "sedia_diambil", "created_at": iso("2026-10-25", "08:00"), "qr_token": "QR-GOCART-MPS-2026-002-MPS",
         "items": [("STK-006", 10, 10, 10, 10, None), ("STK-009", 5, 3, 3, 3, None)],
         "events": [ev(None, "menunggu_semakan_stor", "submit", "a_pemohon", iso("2026-10-25", "08:00")),
                    ev("menunggu_semakan_stor", "menunggu_kelulusan", "review", "a_stor", a_time("2026-10-25 08:30 AM"), "Dawai kokot dikurangkan dari 5 ke 3 kotak mengikut kuota bulanan."),
                    ev("menunggu_kelulusan", "diluluskan", "approve", "a_pelulus", a_time("2026-10-25 09:10 AM"), "Diluluskan mengikut syor stor."),
                    ev("diluluskan", "sedia_diambil", "prepare", "a_stor", a_time("2026-10-26 10:00 AM"), "Siap dibungkus.")]},
        {"ref_no": "GOCART/MPS/2026/003", "applicant": "a_siti_sarah", "purpose": "Penyediaan Laporan Pelan Pembangunan Cawangan",
         "status": "menunggu_semakan_stor", "created_at": iso("2026-10-28", "09:15"), "qr_token": None,
         "items": [("STK-002", 10, None, None, None, None), ("STK-013", 4, None, None, None, None)],
         "events": [ev(None, "menunggu_semakan_stor", "submit", "a_siti_sarah", iso("2026-10-28", "09:15"))]},
    ]


def b_requests():
    b_code = {k: v[0] for k, v in B_ITEMS.items()}
    return [
        {"ref_no": "GOCART/MPS/2026/004", "legacy_ref": "BPSI/MPS/2026/001", "applicant": "b_pemohon",
         "purpose": "Kegunaan cetakan minit mesyuarat penuh dan pengurusan fail bahagian.", "status": "menunggu_semakan_stor",
         "created_at": b_time("12/11/2026, 09:15 PG"), "qr_token": None,
         "items": [(b_code["STK-001"], 10, None, None, None, None), (b_code["STK-002"], 3, None, None, None, None)],
         "events": [ev(None, "menunggu_semakan_stor", "submit", "b_pemohon", b_time("12/11/2026, 09:15 PG"))]},
        {"ref_no": "GOCART/MPS/2026/005", "legacy_ref": "BPSI/MPS/2026/002", "applicant": "b_siti_hajar",
         "purpose": "Penyediaan sijil penghargaan bengkel KIK & fail audit tahunan.", "status": "sedia_diambil",
         "created_at": b_time("11/11/2026, 02:30 PTG"), "qr_token": "QR-MPS-2026-002-VERIFIED",
         "items": [(b_code["STK-004"], 4, 4, 4, 4, None), (b_code["STK-003"], 8, 8, 8, 8, None)],
         "events": [ev(None, "menunggu_semakan_stor", "submit", "b_siti_hajar", b_time("11/11/2026, 02:30 PTG")),
                    ev("menunggu_semakan_stor", "menunggu_kelulusan", "review", "b_stor", b_time("11/11/2026, 03:10 PTG"), "Stok mencukupi – Disyorkan penuh seperti dimohon."),
                    ev("menunggu_kelulusan", "diluluskan", "approve", "b_pelulus", b_time("11/11/2026, 04:05 PTG"), "Diluluskan untuk kegunaan rasmi jabatan."),
                    ev("diluluskan", "sedia_diambil", "prepare", "b_stor", b_time("11/11/2026, 04:05 PTG"))]},
        {"ref_no": "GOCART/MPS/2026/006", "legacy_ref": "BPSI/MPS/2026/003", "applicant": "b_pemohon",
         "purpose": "Keperluan alat tulis dan stapler berat bagi unit pentadbiran am.", "status": "selesai",
         "created_at": b_time("10/11/2026, 10:00 PG"), "qr_token": "QR-MPS-2026-003-VERIFIED",
         "items": [(b_code["STK-001"], 5, 5, 5, 5, 5), (b_code["STK-005"], 2, 2, 2, 2, 2)],
         "events": [ev(None, "menunggu_semakan_stor", "submit", "b_pemohon", b_time("10/11/2026, 10:00 PG")),
                    ev("menunggu_semakan_stor", "menunggu_kelulusan", "review", "b_stor", b_time("10/11/2026, 10:45 PG"), "Stok mencukupi – Disyorkan 5 rim kertas & 2 unit stapler."),
                    ev("menunggu_kelulusan", "diluluskan", "approve", "b_pelulus", b_time("10/11/2026, 11:30 PG"), "Diluluskan."),
                    ev("diluluskan", "sedia_diambil", "prepare", "b_stor", b_time("10/11/2026, 11:30 PG")),
                    ev("sedia_diambil", "selesai", "receive", "b_stor", b_time("10/11/2026, 02:20 PTG"))]},
    ]


def request_rows():
    out = []
    for r in a_requests() + b_requests():
        r["items"] = [dict(zip(("code", "qty_requested", "qty_recommended", "qty_approved", "qty_issued", "qty_received"), i))
                      for i in r["items"]]
        out.append(r)
    return out


SETTINGS = [  # key, value, type, group
    ("app_name", "GoCart", "text", "jenama"), ("app_badge", "e-KEW.PS-8 v2.0", "text", "jenama"),
    ("app_expansion", "Government Cart", "text", "jenama"),
    ("system_title", "Sistem Permohonan Stok Digital Stor Utama MPS", "text", "jenama"),
    ("org_name", "Majlis Perbandaran Selayang", "text", "organisasi"), ("org_short", "MPS", "text", "organisasi"),
    ("dept_name", "Jabatan Khidmat Pengurusan", "text", "organisasi"), ("store_name", "Stor Utama MPS", "text", "organisasi"),
    ("kik_group", "Administra", "text", "organisasi"), ("kik_event", "Pertandingan Cetus Idea KIK 5.0 MPS 2026", "text", "organisasi"),
    ("logo", "mps-logo.png", "image", "jenama"),
    ("ref_format", "GOCART/MPS/{tahun}/{bil:3}", "format", "aliran"), ("qr_format", "QR-{ref}-MPS", "format", "aliran"),
    ("demo_mode", "true", "bool", "akses"), ("session_hours", "12", "number", "akses"),
    ("lockout_attempts", "5", "number", "akses"), ("lockout_minutes", "15", "number", "akses"),
    ("copyright", "Majlis Perbandaran Selayang © 2026 Hak Cipta Terpelihara", "text", "jenama"),
    ("dev_cost", "RM 0.00", "text", "kpi"), ("dev_cost_label", "Kos Pembangunan System (In-House KIK)", "text", "kpi"),
    ("market_value", "RM 30,000.00 – RM 55,000.00", "text", "kpi"),
    ("kewps8_circular", "Pekeliling Perbendaharaan Malaysia", "text", "kewps8"),
    ("kewps8_annex", "AM 6.5 Lampiran B", "text", "kewps8"), ("kewps8_code", "KEW.PS-8", "text", "kewps8"),
    ("kewps8_title", "BORANG PERMOHONAN STOK", "text", "kewps8"), ("kewps8_subtitle", "(INDIVIDU KEPADA STOR)", "text", "kewps8"),
    ("kewps8_rows", "10", "number", "kewps8"),
]
KPIS = [  # code, target, mode, manual_value
    ("masa_proses", "Sekurang-kurangnya 50% (Dari 2-5 hari kepada 15-30 minit)", "computed", None),
    ("borang_fizikal", "Sekurang-kurangnya 85% (Paperless workflow)", "computed", None),
    ("rekod_digital", "100% bagi pengguna sistem GoCart", "computed", None),
    ("masa_kelulusan", "Sekurang-kurangnya 50% melalui tandatangan digital", "computed", None),
    ("kepuasan", "Sekurang-kurangnya 80% kepuasan positif", "manual", "96.4%"),
]
# stage, label, manual hours, then the two workflow actions the stage is measured between (None: the cart keeps no start time).
STAGES = [("pengisian", "Pengisian", 12, None, None), ("semakan_stor", "Semakan Stor", 0, "submit", "review"),
          ("kelulusan", "Kelulusan", 48, "review", "approve"), ("pengeluaran", "Pengeluaran", 24, "approve", "receive")]


def main():
    media = HERE / "media"
    media.mkdir(exist_ok=True)
    rows = items()
    for row in rows:
        drawn = media / "stok" / str(row.get("image"))
        if drawn.suffix == ".svg" and drawn.exists():
            # Drawn plate (no real photo exists).
            row["image_key"] = f"stok/{drawn.name}"
        elif row.get("image") and (CUTOUTS / row["image"]).exists():
            target = f"stok/{row['code']}.png"
            (media / "stok").mkdir(exist_ok=True)
            shutil.copy(CUTOUTS / row["image"], media / target)
            row["image_key"] = target
        row.pop("image", None)
    shutil.copy(CUTOUTS / "mps-logo.png", media / "mps-logo.png")
    seed = {
        "settings": [dict(zip(("key", "value", "type", "grp"), s)) for s in SETTINGS],
        "departments": DEPARTMENTS,
        "roles": ["pemohon", "stor", "pelulus", "admin"],
        "users": [dict(zip(("key", "staff_no", "name", "title", "department", "role"), u), demo=1) for u in USERS],
        "categories": list(dict.fromkeys(r["category"] for r in rows)),
        "stock_items": rows,
        "statuses": [dict(zip(("code", "label", "stamp_style", "color_token", "step_no", "is_terminal"), s)) for s in STATUSES],
        "workflow_steps": [dict(zip(("no", "title", "actor_label", "role_code"), s)) for s in STEPS],
        "transitions": [dict(zip(("from_status", "action", "role_code", "to_status", "label_key", "needs_note"), t)) for t in TRANSITIONS],
        "requests": request_rows(),
        "kpis": [dict(zip(("code", "target", "mode", "manual_value"), k)) for k in KPIS],
        "stage_baselines": [dict(zip(("stage", "label", "manual_hours", "from_action", "to_action"), s)) for s in STAGES],
        "audit_log": [
            {"at": iso("2026-10-28", "09:15"), "actor": "a_siti_sarah", "action": "Mengemukakan permohonan GoCart GOCART/MPS/2026/003"},
            {"at": iso("2026-10-26", "10:00"), "actor": "a_stor", "action": "Kemaskini status GOCART/MPS/2026/002 kepada Sedia Diambil"},
        ],
    }
    (HERE / "seed.json").write_text(json.dumps(seed, ensure_ascii=False, indent=1), encoding="utf-8")
    print({k: len(v) for k, v in seed.items()})


if __name__ == "__main__":
    main()
