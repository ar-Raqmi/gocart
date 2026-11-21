# GoCart app

Server-rendered, multi-page stock-request portal for Majlis Perbandaran Selayang: Hono on Cloudflare Pages Functions,
D1 for data, R2 for photos. Four working roles (Pemohon, Stor, Pelulus, Penerima) carry a request from the cart to a
printed KEW.PS-8; a fifth (Admin) edits every label, colour, status, workflow step, number format and KPI figure.
Look: a warm-paper ledger style with crimson ink. Live at https://go-cart.pages.dev/ (see Deploy below).

## Run

```bash
npm install
npm run start:local     # fresh state -> migrate -> seed -> admin password -> http://localhost:8788
```

`start:local` (`scripts/dev-local.mjs`) deletes `.wrangler/state`, applies `migrations/`, loads `seed/`, gives the admin
user `MPS-ADM01` a password generated with crypto randomness and writes URL, No. Pekerja and password to
`app/.local-admin.txt` (mode 600, gitignored). The password is never printed. `--no-serve` stops after that file.

The same steps by hand, e.g. to keep the data you already have:

```bash
npm run db:migrate      # applies migrations/ to local D1
npm run seed            # wipes + reloads D1 and R2 from seed/ (safe to repeat)
npm run dev             # http://localhost:8788
```

State lives in `.wrangler/state`. Set `GOCART_PERSIST_TO=.wrangler/state-<name>` (and `PORT=<port>`) on all three
commands to work on a separate copy.

## Signing in

- **Admin login**: open `.local-admin.txt` after `npm run start:local` and sign in on `/` with that No. Pekerja and
  password. To set any user's password yourself: `GOCART_PASSWORD='...' npm run user:create -- MPS-10482` (add
  `--name --role [--title]` to create a new user). No password exists anywhere in code or seed.
- **Demo mode**: while setting `demo_mode` is `true` (the seed default) the login page shows one quick-login card per
  demo user and every page carries a strip that switches to the first demo user of each role. Turn it off in
  Admin > Sistem > Tetapan (`/admin/tetapan`, group Akses); demo logins are then refused by the server as well.
- Lockout: 5 wrong passwords lock a user for 15 minutes (settings `lockout_attempts`, `lockout_minutes`).

## Test

```bash
npm run check       # typecheck + unit tests + every e2e file; stops at the first failing stage
npm run typecheck   # tsc --noEmit over src, functions, test, scripts/lib
npm test            # vitest in workerd with a real D1 (test/core)
npm run e2e         # every test/e2e/test_*.py; `npm run e2e -- journey stor` runs only those
npm run visual -- --compare <dir>   # screenshots of every role page at 1280 px, pixel-diffed against <dir>
npm run visual -- --width 390 --out <dir>   # the same at another width
```

`npm run e2e` (`scripts/e2e.mjs`) runs each file as its own process on its own port and fresh state dir
(`.wrangler/state-e2e-<name>`), keeps going after a failure and exits non-zero when any file failed. It refuses to
start if two files share a port or a state name. The files use `../tools/.venv` (a Python venv with Playwright; see the root README).

| file | port | what it proves |
|---|---|---|
| `test_smoke.py` | 8795 | every role signs in, is fenced in, password login, media |
| `test_pemohon.py` | 8796 | katalog, troli, submit, applicant receipt, counter receipt |
| `test_stor.py` | 8797 | review, reject, approve, prepare, inventory, KEW.PS-8 |
| `test_admin.py` | 8798 | every editor, theme, ref format, stage spans, password reset, audit |
| `test_journey.py` | 8799 | one request through all four roles, stock, KEW.PS-8, audit, fences, CSRF |
| `test_ux.py` | 8800 | acceptance test: stepper, add to cart without a reload, no-JS path, every page at 1440/1280/1024/768/390 |
| `visual.py` | 8794 | not a test: the screenshot + pixel-diff tool |

Screenshots land in `test/e2e/shots/` (gitignored).

## Architecture map

| path | what it is |
|---|---|
| `functions/[[path]].ts` | Pages catch-all -> `src/app.ts`. `public/_routes.json` keeps `/assets/*` static. |
| `src/app.ts` | middleware order: secure headers -> `/media/*` -> `boot` -> `csrf` -> role sub-apps -> 404/500 pages |
| `src/middleware.ts` | `boot` (settings + copy + theme + nav in one D1 batch, session -> `c.var.user`), `csrf`, `requireRole()`, session cookie |
| `src/csrf.ts` | form token: derived from the session cookie (or a per-browser cookie when signed out), origin check |
| `src/app-env.ts` | `AppEnv`: bindings `DB`, `MEDIA`; `c.var.repos / settings / t / copy / nav / roles / auth / user / themeCss` |
| `src/core/db.ts` | `BaseRepository` (`all`, `first`, `run`, `stmt`, `batch`) |
| `src/core/repos/` | `UserRepo` (+sessions), `StockRepo`, `RequestRepo` (+cart), `SettingsRepo`, `WorkflowRepo`, `KpiRepo`, `AuditRepo`, `TableGateway` (generic rows for the admin table editor) |
| `src/core/workflow.ts` | `WORKFLOW_ACTIONS`, `mayRead()`, `Workflow.load()`, `allowedActions(request, user)`, `apply(request \| null, action, user, payload)`; throws `WorkflowError(code)` |
| `src/core/kewps8.ts`, `receipt.ts` | KEW.PS-8 model (9 columns, 3 signatories); who received a request |
| `src/core/theme.ts`, `copy.ts` | theme_tokens -> `:root{...}` with derived shades; `t(key, vars)`, a missing key renders `⟦key⟧` |
| `src/core/auth.ts`, `password.ts`, `qr.ts`, `ids.ts`, `time.ts` | PBKDF2-SHA256 100k, hashed session tokens, lockout, demo login; QR SVG (uqr); `nextRef()`; MYT timestamps |
| `src/ui/html.ts` | ``html`...` `` (auto-escaping) and `raw()` |
| `src/ui/layout.ts`, `pages.ts` | shell (demo strip, masthead, rail, sheet, footer); `render()`, `htmlPage()`, `problemPage()`, `setFlash()` |
| `src/ui/components.ts`, `forms.ts`, `icons.ts` | `stamp`, `tracker`, `ledger`, `tableScroll`, `plate`, `pageHead`, `note`, `cartButton`; `field`, `input`, `select`, `textarea`, `qtyInput` (officer cells), `qtyStepper` (the one -/+ control), `button`, `linkButton`, `postButton`, `modalPage`; `icon` |
| `src/routes/<role>.ts` | one Hono sub-app per role: `auth`, `pemohon`, `penerima`, `stor`, `pelulus`, `dokumen` (KEW.PS-8, `/qr/:id.svg`), `admin`, `media` |
| `src/views/<role>/` | page templates; `views/admin/schema.ts` is the field-schema map the generic table editor is driven by |
| `public/assets/` | `kit.css` (design A kit), `pages.css` (role pages), `admin.css` + `admin.js` (admin panel), `auth.css` (login), `app.js` (optional enhancement: confirm prompts, stepper, cart saves via fetch + toasts, pending submit buttons, table scroll cues), fonts, img. Colours only as `var(--token)`. |
| `migrations/` | `0001_init.sql` schema, `0002_integration.sql` (nav `also`, receipt columns, stage spans) |
| `seed/` | `seed.json` (written by `build_seed.py`) + `media/`, `copy/<module>.json`, `theme.json`, `nav.json` |
| `scripts/` | `dev-local.mjs`, `seed.mjs`, `create-user.mjs`, `e2e.mjs`, `lib/seed-data.mjs` (shared with the unit tests), `lib/local.mjs`, `lib/root.mjs` |
| `test/core/`, `test/e2e/` | vitest units; `harness.py` (`GoCartApp`, `demo_login`, `check`, `sql`, `shot`) + the files above |

## How to

### Add a page to a role

1. **Route** in `src/routes/<role>.ts`, behind the role guard already there:

   ```ts
   stor.get("/stor/laporan", async (c) => {
     const rows = await c.var.repos.requests.list({ statuses: ["selesai"] });
     return render(c, { title: c.var.t("stor.report.title"), body: reportPage(c.var.t, rows) });
   });
   ```

2. **View** in `src/views/<role>/<page>.ts`: a function returning ``html`...` ``. Interpolated values are escaped;
   nest other ``html`` `` results or arrays of them. Never build markup by string concatenation.
3. **CSS**: page rules go in `public/assets/pages.css` under a section for the page, never in a `<style>` block.
   Every shell page loads `kit.css` then `pages.css`, so a class name must mean one thing across all pages.
4. **Forms**: plain `<form method="post">`; the handler does its work, calls `setFlash(c, "ok", t(...))` and returns
   `c.redirect(path, 303)`. On a validation error re-render the form with `render(c, page, 422)`. Do not add a CSRF
   field: `htmlPage()` puts the token into every POST form and `csrf` checks it on every POST.
5. **Workflow actions**: `const workflow = await Workflow.load(c.var.repos, c.var.settings, c.var.t)`, then
   `workflow.allowedActions(request, user)` decides which buttons to draw (label = `t(transition.label_key)`) and
   `workflow.apply(request, action, user, { note, quantities, remarks, receipt })` performs it. Catch `WorkflowError`
   and show `t("workflow.error." + error.code, { item: error.detail })`.
6. **Nav**: add a row in Admin > Aliran > Navigasi (or `seed/nav.json`). `also` lists extra path prefixes that light
   the same rail tab (`/troli` lights the katalog tab). The first row of a role is its landing page after login.
7. **Modal screens** of the design are their own GET page using `modalPage({...})` inside the sheet.
8. **e2e**: `test/e2e/test_<name>.py` with `GoCartApp("<name>", <unused port>)` from `harness.py`.

### Add a whole role

Insert the role in `roles` (seed: `roles` in `build_seed.py`), give it `role.<code>.label|sub|desc` copy, at least one
`nav_items` row, a `src/routes/<role>.ts` sub-app guarded by `requireRole("<code>")` and mounted in `src/app.ts`, and
the `transitions` rows that say what it may do. `Workflow` needs no change unless the role brings a new action code.

### Add a copy key

Every visible string is `t("module.key")`. Add the key to `seed/copy/<module>.json` (`{"key": "text"}`; `{name}`
placeholders are filled from `t(key, { name })`), then `npm run seed`. Keys are global: the seed fails on a duplicate.
A key you forgot shows as `⟦key⟧`, which every e2e file treats as a failure. On a running system edit texts in
Admin > Sistem > Teks (`/admin/teks`) instead: the seed wipes edits.

### Add a setting

1. Add `(key, value, type, group)` to `SETTINGS` in `seed/build_seed.py` and run `python3 app/seed/build_seed.py`
   (types: `text`, `longtext`, `bool`, `number`, `color`, `image`, `format`).
2. Add its label `setting.<key>` (and `admin.grp.<group>` for a new group) to `seed/copy/admin.json`.
3. Read it with `c.var.settings.get("<key>")`. It is editable at `/admin/tetapan` with no further code.

## Decisions worth knowing

- **CSRF**: every request that is not GET/HEAD/OPTIONS must carry `_csrf` = SHA-256 of the session cookie (signed
  out: of a random `gocart_csrf` cookie issued with the login page) and must not come from another site
  (`Sec-Fetch-Site`, `Origin`). This covers all roles, the login forms, logout and the demo strip. The pages are sent
  with `Referrer-Policy: no-referrer`, under which browsers send `Origin: null` on same-origin form posts, hence the
  fetch-site check. A lookup that changes nothing but shares a form with a POST (`/kaunter/imbas` "Semak Token") is a
  POST too, so the token never lands in a URL.
- **Nav is data** (`nav_items`): role, path, `also`, label key, icon, order. The first entry of a role is its landing page.
- **Receipt**: the `receive` event stores `receiver_name`, `receiver_title` and `received_via` (`qr` at the counter,
  `digital` when the applicant confirms on `/permohonan/:id`). `/kaunter` stays penerima-only. Seeded receive events
  get the acting user as receiver.
- **KEW.PS-8 Catatan** (prototype B's mapping, texts in `seed/copy/dokumen.json`): Permohonan = the line's remark, else
  `Syor Stor: {qty}`; Pegawai Pelulus = the approver's note, else `Diluluskan`; Perakuan Penerimaan = `Imbasan QR Sah`
  or `Pengesahan Digital Pemohon`. Pemohon/Wakil is the named receiver. Baki Sedia Ada is the balance when the form is opened.
- **KPI stage spans are data**: `stage_baselines.from_action` / `to_action` name the two workflow actions a stage is
  measured between; empty = no measured bar (`pengisian`: the cart keeps no start time). Editable in Admin > KPI.
  Computed KPI formulas stay keyed by `kpis.code` (`masa_proses`, `masa_kelulusan`, `rekod_digital`, `borang_fizikal`).
- **Workflow vocabulary**: `WORKFLOW_ACTIONS` in `core/workflow.ts` is the one list of action codes (the admin
  transitions editor validates against it); `mayRead()` is the one read rule (officers: every request; `pemohon`: own).
- **RequestRepo.list**: `statuses: []` means no rows, `undefined` means any status. Every row carries `item_count`;
  `itemsOf(ids)` / `eventsOf(ids)` read lines and events of a whole list in one query each.
- **Theme** is seeded from `seed/theme.json` into `theme_tokens`. A token with an empty value named
  `<base>-tint|-line|-deep` is computed from `<base>`; the admin theme page previews those derived shades live through
  `/admin/tema/pratonton`. Only `#RRGGBB` values are emitted. **Ditolak** = `ss-tolak`: ink-black with a red strike rule.
- **Status stamps**: shape = `statuses.stamp_style` (`.ss-<style>` in kit.css), colour = `statuses.color_token`.
- **Role guard**: signed-out -> 303 to `/`; wrong role -> 403 page in the shell.
- **Schema extras**: `requests.legacy_ref`; `users.failed_logins`, `users.locked_until`; `nav_items`;
  `CHECK (balance >= 0)` on `stock_items`; everything in `0002_integration.sql`.
- **Label keys** generated by the seed: `setting.<key>`, `theme.<name>`, `kpi.<code>.label|note`, `role.<code>.label`,
  `stage.<stage>.label`.
- **Unit-test runner**: `@cloudflare/vitest-plugin` 1.6 + vitest 5 instead of the `@cloudflare/vitest-pool-workers`
  named in the contract, whose latest release pins an older wrangler and vitest 4.

- **Responsive**: >=1440 is the drawn design. Below it each step only takes away: 1280-1439 tighter frame + minimum
  table column widths; 1024-1279 compact masthead; 768-1023 the rail is a tab bar; <768 one column. Data tables sit in
  `.table-scroll` (`tableScroll()`; `ledger()` does it) and scroll inside it, record cards stack. The KEW.PS-8 paper is
  `[data-fixed-layout]` in a scrolling desk. New page CSS adds its narrow-width rules to the media blocks at the end of its file.
- **Cart without reloads**: `/troli/tambah` and `/troli/kemaskini` answer JSON `{ok, count, lines, message}` when asked
  with `Accept: application/json` (app.js, forms marked `data-cart-add` / `data-cart-line`) and flash + 303 otherwise.
  The badge (`[data-cart-count]`) counts units; `[data-cart-lines]` counts lines. Toasts go to the page's
  `[data-toasts]` `role=status` region. e2e: wait with `harness.submit_cart()` / `cart_change()`, not for a page load.

## Known limits

- `Workflow.apply` guards the status update (`WHERE status = <expected>`) and throws `stale` when it did not apply,
  but D1 batches cannot be made conditional: in that race the event and audit rows of the losing request are still written.
- The demo strip switches to the *first* demo user of each role; the login page lists all of them.
- The camera scan on `/kaunter/imbas` needs `BarcodeDetector`; without it the typed token is the path (and the only
  one the e2e files exercise).
- KEW.PS-8 "Baki Sedia Ada" shows today's balance, not the balance at the time of the request (no history is kept).

## Deploy

Cloudflare account of the wrangler login (`npx wrangler whoami`), Pages project `go-cart`, D1 `gocart-db`, R2 `gocart-media` (ids in `wrangler.toml`).

```
npx wrangler d1 migrations apply gocart-db --remote           # schema
node scripts/deploy-sql.mjs --url https://go-cart.pages.dev/   # .deploy/seed.sql + admin password -> .deploy-admin.txt (gitignored)
npx wrangler d1 execute gocart-db --remote --file .deploy/seed.sql   # WIPES and reloads the data
# media: npx wrangler r2 object put gocart-media/<key> --file seed/media/<key> --remote   (every file under seed/media)
npx wrangler pages deploy public --project-name go-cart --branch main
```

Code-only releases need only the last command. Demo one-click logins follow the setting `demo_mode` (Admin > Tetapan Sistem).
