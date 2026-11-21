<h1 align="center">GoCart</h1>
<p align="center">
  <img src=".github/preview.png" alt="GoCart: the picture catalogue, the storekeeper's stock review, the admin KPI dashboard and the generated KEW.PS-8 form" width="100%">
</p>
<p align="center">
  <strong>Check the shelf before you approve the request.</strong>
</p>
<p align="center">
  <img src="https://img.shields.io/badge/Hono-4-8B1A1A?style=flat-square&labelColor=2B1B1B&logo=hono&logoColor=white" alt="Hono 4">
  <img src="https://img.shields.io/badge/TypeScript-5-8B1A1A?style=flat-square&labelColor=2B1B1B&logo=typescript&logoColor=white" alt="TypeScript 5">
  <img src="https://img.shields.io/badge/Cloudflare-Pages%20%C2%B7%20D1%20%C2%B7%20R2-8B1A1A?style=flat-square&labelColor=2B1B1B&logo=cloudflare&logoColor=white" alt="Cloudflare Pages, D1 and R2">
  <img src="https://img.shields.io/badge/Playwright-e2e-8B1A1A?style=flat-square&labelColor=2B1B1B&logo=playwright&logoColor=white" alt="Playwright end-to-end tests">
</p>

A stock-request portal that replaces the paper **KEW.PS-8** form, built for the store of Majlis Perbandaran Selayang (MPS). Hono on Cloudflare Pages Functions, D1 for data and R2 for item photos. The interface is in Bahasa Melayu.

**Live demo:** https://go-cart.pages.dev (sample data only, one-click demo logins)

## Why this exists

On the paper form the approver signed first and the storekeeper looked at the shelf afterwards. Requests were approved for things that were not there, and the form went round again. People called it *kelulusan membuta tuli*, approving blind.

GoCart flips the order. The storekeeper checks and adjusts the quantities against the physical stock **before** the approver sees anything, so the approver only has a one-click decision. It was built as Kumpulan Administra's entry to KIK 5.0 at MPS, from the KEW.PS-8 form (Pekeliling Perbendaharaan AM 6.5, Lampiran B).

## What's inside

**One request, four roles**

Cart → Stor reviews and adjusts → Pelulus approves → Stor prepares → Penerima collects by QR → KEW.PS-8 form

- **Pemohon** browses a picture catalogue, fills a cart without page reloads and states the purpose.
- **Pegawai Stor** reviews each request against the real balance, adjusts quantities, prepares and hands over the stock, and keeps the inventory.
- **Pegawai Pelulus** approves or rejects, with the stock check already done.
- **Penerima** confirms receipt by scanning a QR code at the counter, or the applicant confirms digitally.
- **KEW.PS-8** is generated from the request as one printable page.

**Admin, without a code change**
- Edits every label, colour, status, workflow step, number format and KPI figure.
- Workflow steps and the transitions each role may take are rows in the database.
- An audit log of every action, and a KIK dashboard with the key figures.

**Safety**
- Sign-in lockout after 5 wrong passwords, PBKDF2-SHA256 hashes and hashed session tokens.
- A CSRF token and an origin check on every form post.
- Server-rendered pages that still work with JavaScript off.

## Try it

Open https://go-cart.pages.dev and pick a role on the login page. Demo mode is a setting, and it ships on so that anyone can click through. Turn it off in Admin → Sistem → Tetapan before using it for real.

## Quick start

You need **Node 20 or newer**. Local development uses Wrangler's emulated D1 and R2, so no Cloudflare account is needed.

```bash
git clone https://github.com/ar-Raqmi/gocart.git
cd gocart/app
npm install
npm run start:local     # fresh state, migrate, seed, then http://localhost:8788
```

`start:local` wipes the local state, applies the migrations, loads the sample data and gives the admin user `MPS-ADM01` a random password. The password is written to `app/.local-admin.txt` (gitignored) and never printed. To set a password yourself:

```bash
GOCART_PASSWORD='your-password' npm run user:create -- MPS-10482
```

Run the checks:

```bash
npm run typecheck   # tsc --noEmit
npm test            # 63 unit tests in workerd with a real D1
```

The end-to-end journeys use Python and Playwright, in a venv at `tools/.venv` next to `app/`:

```bash
cd ..                                   # repository root
python3 -m venv tools/.venv
tools/.venv/bin/pip install playwright
tools/.venv/bin/playwright install chromium
cd app && npm run e2e                   # one process and one state directory per test file
```

Deploying to your own Cloudflare account (new D1 and R2 ids, seed and Pages deploy) is in [`app/README.md`](app/README.md#deploy).

## How it is organised

| Path | What it is |
| --- | --- |
| `app/src/core/` | repositories, the workflow engine, auth, QR and the KEW.PS-8 model |
| `app/src/routes/` | one Hono sub-app per role |
| `app/src/views/` | page templates, auto-escaped |
| `app/migrations/`, `app/seed/` | the schema and the sample data and copy |
| `app/test/` | unit tests and Playwright journeys |
| [`app/README.md`](app/README.md) | the full architecture map, how-tos and design decisions |

## The downsides

- **Bahasa Melayu only.** Every label is editable in Admin, but there is no language switch.
- **Built around one workflow.** It follows the KEW.PS-8 flow of one store, so another organisation will need to edit the workflow rows.
- **Cloudflare only.** It uses D1, R2 and Pages Functions directly, so another host means rewriting the data layer.
- **The KPI figures are sample data.** The dashboard shows the baselines from the project proposal, not measured results.
- **A race can leave extra rows.** `Workflow.apply` guards the status update, but D1 batches cannot be made conditional, so the losing request in a race still writes its event and audit rows.
- **"Baki Sedia Ada" is today's balance**, not the balance when the request was made. No history is kept.
- **The camera scan needs `BarcodeDetector`.** Without it the typed token is the way in.
- **The end-to-end tests need Python with Playwright**, in a venv you create yourself (see Quick start).

## Credits and licence

Item photos come from Wikimedia Commons under CC BY and CC BY-SA. Per-file credits are in [`app/seed/media/CREDITS.md`](app/seed/media/CREDITS.md). Fonts are Newsreader and IBM Plex under the SIL OFL.

The Majlis Perbandaran Selayang emblem belongs to MPS. This repository has **no open-source licence yet**, so all rights are reserved; you are welcome to read it and run the demo, but ask first before reusing the code.

---

<div align="center">

*"Indeed, with hardship comes ease."* — 94:6

*🖋️ the pen hasn't lifted*

</div>
