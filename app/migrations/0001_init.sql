-- GoCart schema. Additions beyond the core tables are listed in README "Decisions worth knowing":
--   requests.legacy_ref, users.failed_logins / users.locked_until, nav_items, CHECK (balance >= 0).
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT 'text'
  CHECK (type IN ('text','longtext','bool','number','color','image','format')), grp TEXT NOT NULL DEFAULT '', label_key TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE ui_text (key TEXT PRIMARY KEY, text TEXT NOT NULL, module TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '');
CREATE TABLE theme_tokens (name TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '', label_key TEXT NOT NULL DEFAULT '', grp TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE departments (id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE roles (code TEXT PRIMARY KEY, label_key TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE nav_items (id INTEGER PRIMARY KEY, role_code TEXT NOT NULL REFERENCES roles(code), path TEXT NOT NULL, label_key TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE users (id INTEGER PRIMARY KEY, staff_no TEXT UNIQUE, name TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', department_id INTEGER REFERENCES departments(id),
  role_code TEXT NOT NULL REFERENCES roles(code), active INTEGER NOT NULL DEFAULT 1, pw_hash TEXT, demo INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TEXT);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL);
CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE stock_items (id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category_id INTEGER REFERENCES categories(id), unit TEXT NOT NULL DEFAULT '',
  colour TEXT NOT NULL DEFAULT '', spec TEXT NOT NULL DEFAULT '', unit_price_sen INTEGER, balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  min_level INTEGER NOT NULL DEFAULT 0, warn_level INTEGER NOT NULL DEFAULT 0, image_key TEXT, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE statuses (code TEXT PRIMARY KEY, label TEXT NOT NULL, stamp_style TEXT NOT NULL DEFAULT '', color_token TEXT NOT NULL DEFAULT '', step_no INTEGER NOT NULL DEFAULT 0,
  is_terminal INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE workflow_steps (no INTEGER PRIMARY KEY, title TEXT NOT NULL, actor_label TEXT NOT NULL DEFAULT '', role_code TEXT);
CREATE TABLE transitions (id INTEGER PRIMARY KEY, from_status TEXT, action TEXT NOT NULL, role_code TEXT NOT NULL, to_status TEXT NOT NULL, label_key TEXT NOT NULL DEFAULT '',
  needs_note INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE requests (id INTEGER PRIMARY KEY, ref_no TEXT UNIQUE NOT NULL, legacy_ref TEXT, applicant_id INTEGER NOT NULL REFERENCES users(id), department_id INTEGER REFERENCES departments(id),
  purpose TEXT NOT NULL DEFAULT '', status TEXT NOT NULL REFERENCES statuses(code), created_at TEXT NOT NULL, qr_token TEXT);
CREATE TABLE request_items (id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL REFERENCES requests(id), stock_item_id INTEGER NOT NULL REFERENCES stock_items(id), qty_requested INTEGER NOT NULL,
  qty_recommended INTEGER, qty_approved INTEGER, qty_issued INTEGER, qty_received INTEGER, remark TEXT NOT NULL DEFAULT '');
CREATE TABLE request_events (id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL REFERENCES requests(id), from_status TEXT, to_status TEXT NOT NULL, action TEXT NOT NULL, actor_id INTEGER REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
CREATE TABLE carts (user_id INTEGER NOT NULL REFERENCES users(id), stock_item_id INTEGER NOT NULL REFERENCES stock_items(id), qty INTEGER NOT NULL, PRIMARY KEY (user_id, stock_item_id));
CREATE TABLE kpis (code TEXT PRIMARY KEY, label_key TEXT NOT NULL DEFAULT '', target TEXT NOT NULL DEFAULT '', baseline TEXT NOT NULL DEFAULT '', unit TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'manual' CHECK (mode IN ('computed','manual')), manual_value TEXT, note_key TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE stage_baselines (stage TEXT PRIMARY KEY, label_key TEXT NOT NULL DEFAULT '', manual_hours REAL NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor_id INTEGER REFERENCES users(id), action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
CREATE INDEX idx_requests_status ON requests(status);
CREATE INDEX idx_requests_applicant ON requests(applicant_id);
CREATE INDEX idx_request_items_request ON request_items(request_id);
CREATE INDEX idx_request_events_request ON request_events(request_id);
CREATE INDEX idx_nav_role ON nav_items(role_code, sort);
