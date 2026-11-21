// Turns seed.json + copy + theme + nav into parametrised INSERTs. Pure (no node APIs) so the unit
// tests load exactly the same rows into their in-memory D1 as scripts/seed.mjs loads into local D1.

/** Wipe order: children before parents. */
export const TABLES = ["sessions", "carts", "audit_log", "request_events", "request_items", "requests", "transitions",
  "workflow_steps", "statuses", "stock_items", "categories", "nav_items", "users", "roles", "departments",
  "stage_baselines", "kpis", "theme_tokens", "ui_text", "settings"];

const BATCH_SIZE = 40;

function insert(table, row) {
  const columns = Object.keys(row);
  const marks = columns.map(() => "?").join(", ");
  return { sql: `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${marks})`, params: columns.map((c) => row[c] ?? null) };
}

function idByKey(rows, key) {
  return new Map(rows.map((row, index) => [key(row), index + 1]));
}

function copyRows(copy, seed) {
  const seen = new Map();
  const rows = [];
  const add = (key, text, module) => {
    if (seen.has(key)) throw new Error(`duplicate ui_text key "${key}" in ${module} and ${seen.get(key)}`);
    seen.set(key, module);
    rows.push(insert("ui_text", { key, text, module }));
  };
  for (const [module, texts] of Object.entries(copy)) for (const [key, text] of Object.entries(texts)) add(key, text, module);
  // seed.json carries the stage label as text; the schema stores a key, so the text lands in ui_text.
  for (const row of seed.stage_baselines) add(`stage.${row.stage}.label`, row.label, "seed");
  return rows;
}

function referenceRows(seed, theme, nav) {
  return [
    ...seed.settings.map((row, i) => insert("settings", { ...row, label_key: `setting.${row.key}`, sort: i + 1 })),
    ...theme.map((row, i) => insert("theme_tokens", { name: row.name, value: row.value, grp: row.grp, label_key: `theme.${row.name}`, sort: i + 1 })),
    ...seed.departments.map((name, i) => insert("departments", { id: i + 1, code: `J${String(i + 1).padStart(2, "0")}`, name, active: 1 })),
    ...seed.roles.map((code, i) => insert("roles", { code, label_key: `role.${code}.label`, sort: i + 1 })),
    ...nav.map((row, i) => insert("nav_items", { id: i + 1, role_code: row.role, path: row.path, also: row.also ?? "", label_key: row.label_key, icon: row.icon, sort: i + 1 })),
    ...seed.categories.map((name, i) => insert("categories", { id: i + 1, name, sort: i + 1 })),
    ...seed.statuses.map((row, i) => insert("statuses", { ...row, sort: i + 1 })),
    ...seed.workflow_steps.map((row) => insert("workflow_steps", row)),
    ...seed.transitions.map((row, i) => insert("transitions", { id: i + 1, ...row, sort: i + 1 })),
    ...seed.kpis.map((row, i) => insert("kpis", { ...row, label_key: `kpi.${row.code}.label`, note_key: `kpi.${row.code}.note`, sort: i + 1 })),
    ...seed.stage_baselines.map((row, i) => insert("stage_baselines", { stage: row.stage, label_key: `stage.${row.stage}.label`, manual_hours: row.manual_hours,
      from_action: row.from_action ?? null, to_action: row.to_action ?? null, sort: i + 1 })),
  ];
}

function peopleAndStock(seed, ids) {
  const users = seed.users.map((row, i) => insert("users", {
    id: i + 1, staff_no: row.staff_no, name: row.name, title: row.title, department_id: ids.department.get(row.department),
    role_code: row.role, active: 1, demo: row.demo ?? 0,
  }));
  const stock = seed.stock_items.map((row, i) => {
    const { category, ...rest } = row;
    return insert("stock_items", { id: i + 1, ...rest, category_id: ids.category.get(category), active: 1, sort: i + 1 });
  });
  return [...users, ...stock];
}

/**
 * Receiver columns of a seeded `receive` event: the acting user took the goods; it was a digital confirmation when
 * that user is the applicant, otherwise a QR hand-over at the counter. Other events carry no receipt.
 */
function receiptOf(seed, request, event) {
  if (event.action !== "receive") return {};
  const actor = seed.users.find((user) => user.key === event.actor);
  return { receiver_name: actor.name, receiver_title: actor.title, received_via: event.actor === request.applicant ? "digital" : "qr" };
}

function requestRows(seed, ids) {
  const rows = [];
  seed.requests.forEach((request, i) => {
    const id = i + 1;
    const applicant = seed.users.find((user) => user.key === request.applicant);
    rows.push(insert("requests", {
      id, ref_no: request.ref_no, legacy_ref: request.legacy_ref ?? null, applicant_id: ids.user.get(request.applicant),
      department_id: ids.department.get(applicant.department), purpose: request.purpose, status: request.status,
      created_at: request.created_at, qr_token: request.qr_token,
    }));
    for (const item of request.items) {
      const { code, ...quantities } = item;
      rows.push(insert("request_items", { request_id: id, stock_item_id: ids.stock.get(code), ...quantities }));
    }
    for (const event of request.events) {
      rows.push(insert("request_events", { request_id: id, from_status: event.from, to_status: event.to, action: event.action,
        actor_id: ids.user.get(event.actor), note: event.note ?? "", at: event.at, ...receiptOf(seed, request, event) }));
    }
  });
  for (const row of seed.audit_log) rows.push(insert("audit_log", { at: row.at, actor_id: ids.user.get(row.actor), action: row.action, detail: row.detail ?? "" }));
  return rows;
}

/** @returns {{sql: string, params: unknown[]}[]} wipe + load, in dependency order */
export function buildSeedStatements({ seed, copy, theme, nav }) {
  const ids = {
    department: idByKey(seed.departments, (name) => name),
    category: idByKey(seed.categories, (name) => name),
    user: idByKey(seed.users, (row) => row.key),
    stock: idByKey(seed.stock_items, (row) => row.code),
  };
  return [
    ...TABLES.map((table) => ({ sql: `DELETE FROM ${table}`, params: [] })),
    ...referenceRows(seed, theme, nav),
    ...copyRows(copy, seed),
    ...peopleAndStock(seed, ids),
    ...requestRows(seed, ids),
  ];
}

/** Applies statements through any D1Database-shaped binding (local platform proxy or vitest env). */
export async function applySeed(db, statements) {
  for (let start = 0; start < statements.length; start += BATCH_SIZE) {
    const chunk = statements.slice(start, start + BATCH_SIZE);
    await db.batch(chunk.map((statement) => db.prepare(statement.sql).bind(...statement.params)));
  }
}
