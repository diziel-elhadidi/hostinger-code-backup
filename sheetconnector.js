'use strict';
/* ============================================================================
 * sheetconnector.js — موصّل واحد للشيت، قابل لإعادة الاستخدام مع أي شيت وأي تاب
 *
 * المطلوب (أمر محمد ٢ يناير ٢٠٢٧ ٩:٠٢م): «تطوير إمكانية الربط مع الشيت من داخل ديزل
 * بطريقة قابلة لإعادة الاستخدام مستقبلًا مع شيتات أخرى». يعني: **موصّل واحد** بياخد
 * إعداد (اسم، نوع المزوّد، رقم الشيت، اسم التاب، عمود المفتاح، خريطة الأعمدة) —
 * مش كود مكتوب بالإيد لكل تاب. غرفة القيادة بقت مجرد عميل واحد عليه.
 *
 * المزوّدون: google_sheets (خدمة حساب خدمة) · csv (ملف على الديسك) · memory (للاختبارات).
 * المفاتيح والأسرار من البيئة/الخزنة، مش من المستودع: DIZIEL_GOOGLE_SA (JSON كامل)
 * أو GOOGLE_SA_EMAIL + GOOGLE_SA_KEY. مفيش مفتاح = NO_CREDENTIALS صريح، مش نجاح صامت.
 *
 * الضمانات: مفتاح فريد للصفوف (idempotent upsert) · كشف التكرار داخل الدفعة ·
 * تسجيل كل محاولة في sheet_sync_log (نجحت أو فشلت) · سقف دفعة · مهلة زمنية.
 * ========================================================================== */
const D = require('./db');
const crypto = require('node:crypto');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');

const PROVIDERS = ['google_sheets', 'csv', 'memory'];
const MAX_ROWS = 5000;
const SETTINGS_KEY = 'sheet_connectors';
const memStore = Object.create(null);

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS sheet_sync_log(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL, connector TEXT NOT NULL, direction TEXT,
    ok INTEGER NOT NULL, rows_in INTEGER DEFAULT 0, rows_written INTEGER DEFAULT 0,
    duplicates INTEGER DEFAULT 0, code TEXT, error TEXT, by_user TEXT
  );
  CREATE INDEX IF NOT EXISTS sheet_sync_log_at ON sheet_sync_log(at DESC);`);
  return true;
}

const str = (v) => String(v == null ? '' : v).trim();
const now = () => new Date().toISOString();

function log(entry) {
  try {
    ensure();
    D.db.prepare('INSERT INTO sheet_sync_log(at,connector,direction,ok,rows_in,rows_written,duplicates,code,error,by_user) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(now(), str(entry.connector) || '-', str(entry.direction) || null, entry.ok ? 1 : 0,
        Number(entry.rows_in) || 0, Number(entry.rows_written) || 0, Number(entry.duplicates) || 0,
        entry.code || null, entry.error ? String(entry.error).slice(0, 500) : null, entry.by_user || null);
  } catch (e) { console.error('sheet_sync_log:', e && e.message); }
}

// ---- الإعدادات: كلها في مكان واحد، وأي شيت جديد = إعداد جديد مش كود جديد ----
function all() {
  try { const v = (D.getSettings() || {})[SETTINGS_KEY]; return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
}
function get(name) { return all()[str(name)] || null; }
function list() {
  return Object.entries(all()).map(([name, c]) => ({
    name, provider: c.provider, spreadsheet_id: c.spreadsheet_id || null, tab: c.tab || null,
    key_column: c.key_column || null, direction: c.direction || 'push', columns: c.columns || {},
  }));
}
function validate(cfg) {
  const c = cfg || {};
  const name = str(c.name);
  if (!/^[a-z][a-z0-9_]{2,40}$/.test(name)) return { ok: false, code: 'BAD_NAME', note: 'الاسم بحروف إنجليزي صغيرة وأرقام و_ (٣–٤٠)' };
  const provider = str(c.provider || 'google_sheets');
  if (!PROVIDERS.includes(provider)) return { ok: false, code: 'BAD_PROVIDER', note: 'المزوّد لازم يكون ' + PROVIDERS.join(' / ') };
  if (!c.columns || typeof c.columns !== 'object' || !Object.keys(c.columns).length) return { ok: false, code: 'NO_COLUMNS', note: 'خريطة الأعمدة مطلوبة (حقل النظام ← عنوان العمود)' };
  if (!str(c.key_column)) return { ok: false, code: 'NO_KEY', note: 'عمود المفتاح مطلوب — التكرار بيتكشف بيه' };
  if (provider === 'google_sheets' && (!str(c.spreadsheet_id) || !str(c.tab))) return { ok: false, code: 'NO_TARGET', note: 'رقم الشيت واسم التاب مطلوبين لمزوّد جوجل' };
  if (!Object.prototype.hasOwnProperty.call(c.columns, str(c.key_column))) return { ok: false, code: 'KEY_NOT_MAPPED', note: 'عمود المفتاح لازم يكون في خريطة الأعمدة' };
  return { ok: true, code: 'OK', value: {
    name, provider,
    spreadsheet_id: str(c.spreadsheet_id), tab: str(c.tab),
    key_column: str(c.key_column), columns: c.columns,
    direction: ['push', 'pull', 'both'].includes(str(c.direction)) ? str(c.direction) : 'push',
    header_row: Number(c.header_row) || 1,
  } };
}
function save(cfg, by) {
  const v = validate(cfg);
  if (!v.ok) { const e = new Error(v.note); e.status = 400; e.code = v.code; throw e; }
  const map = Object.assign({}, all()); map[v.value.name] = v.value;
  D.setSetting(SETTINGS_KEY, map, by);
  try { D.audit(by || 'النظام', 'sheet_connector_save', 'settings', v.value.name, { provider: v.value.provider, tab: v.value.tab }); } catch (e) { /* التدقيق مش شرط للنجاح */ }
  return v.value;
}
function remove(name, by) {
  const map = Object.assign({}, all()); delete map[str(name)];
  D.setSetting(SETTINGS_KEY, map, by);
  try { D.audit(by || 'النظام', 'sheet_connector_remove', 'settings', str(name), null); } catch (e) { }
  return true;
}

// ---- أسرار جوجل: من البيئة/الخزنة بس ----
function creds() {
  const raw = process.env.DIZIEL_GOOGLE_SA || '';
  if (raw) {
    try { const j = JSON.parse(raw); if (j.client_email && j.private_key) return { email: j.client_email, key: String(j.private_key).replace(/\\n/g, '\n') }; } catch (e) { /* JSON بايظ = مفيش اعتماد */ }
  }
  const email = process.env.GOOGLE_SA_EMAIL || '', key = process.env.GOOGLE_SA_KEY || '';
  if (email && key) return { email, key: String(key).replace(/\\n/g, '\n') };
  return null;
}
let _tok = { v: null, exp: 0 };
function b64u(b) { return Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function request(opts, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(opts, (res) => {
      let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => {
        let j = null; try { j = d ? JSON.parse(d) : null; } catch (e) { j = null; }
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(j);
        const err = new Error('HTTP ' + res.statusCode + ' ' + (j && (j.error_description || (j.error && j.error.message) || j.error) || d.slice(0, 200)));
        err.status = res.statusCode; err.body = j; return reject(err);
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('timeout')));
    if (body) req.write(body);
    req.end();
  });
}
async function token() {
  if (_tok.v && Date.now() < _tok.exp - 60000) return _tok.v;
  const c = creds();
  if (!c) { const e = new Error('مفيش اعتماد جوجل مضبوط على السيرفر (DIZIEL_GOOGLE_SA أو GOOGLE_SA_EMAIL/GOOGLE_SA_KEY)'); e.code = 'NO_CREDENTIALS'; throw e; }
  const iat = Math.floor(Date.now() / 1000);
  const claim = { iss: c.email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 };
  const unsigned = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64u(JSON.stringify(claim));
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(c.key);
  const body = 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + encodeURIComponent(unsigned + '.' + b64u(sig));
  const r = await request({ method: 'POST', host: 'oauth2.googleapis.com', path: '/token', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } }, body);
  if (!r || !r.access_token) { const e = new Error('جوجل ما رجّعش توكن'); e.code = 'NO_TOKEN'; throw e; }
  _tok = { v: r.access_token, exp: Date.now() + (Number(r.expires_in || 3600) * 1000) };
  return _tok.v;
}
function a1(tab, from, to) { return `'${String(tab).replace(/'/g, "''")}'!${from}:${to}`; }
function colLetter(n) { let s = ''; n = Math.max(1, n); while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }

// ---- التحويل: صفوف النظام ← صفوف الشيت بالخريطة ----
function toSheetRows(cfg, rows) {
  const fields = Object.keys(cfg.columns);
  const header = fields.map((f) => cfg.columns[f]);
  const seen = new Map();
  let duplicates = 0;
  for (const r of rows) {
    const k = str(r[cfg.key_column]);
    if (!k) continue;
    if (seen.has(k)) duplicates++;
    seen.set(k, fields.map((f) => { const v = r[f]; return v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)); }));
  }
  return { header, body: Array.from(seen.values()), keys: Array.from(seen.keys()), duplicates, rows_in: rows.length, rows_out: seen.size };
}
function fromSheetRows(cfg, grid) {
  const fields = Object.keys(cfg.columns);
  const header = (grid[0] || []).map(str);
  const idx = {};
  fields.forEach((f) => { idx[f] = header.indexOf(str(cfg.columns[f])); });
  const out = [];
  for (const row of grid.slice(1)) {
    const o = {};
    fields.forEach((f) => { o[f] = idx[f] >= 0 ? (row[idx[f]] == null ? '' : row[idx[f]]) : ''; });
    out.push(o);
  }
  return { rows: out, missing_columns: fields.filter((f) => idx[f] < 0).map((f) => cfg.columns[f]) };
}

// ---- المزوّدون ----
const TRANSPORT = {
  async push(cfg, rows) {
    const t = toSheetRows(cfg, rows);
    if (cfg.provider === 'memory') { memStore[cfg.name] = t; return { ok: true, code: 'MEMORY_OK', written: t.rows_out, duplicates: t.duplicates, rows_in: t.rows_in }; }
    if (cfg.provider === 'csv') {
      const dir = path.join(D.DATA_DIR, 'sheet-out'); fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, cfg.name + '.csv');
      const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      fs.writeFileSync(file, [t.header].concat(t.body).map((r) => r.map(esc).join(',')).join('\n') + '\n', 'utf8');
      return { ok: true, code: 'CSV_OK', written: t.rows_out, duplicates: t.duplicates, rows_in: t.rows_in, file: file.replace(D.DATA_DIR, '<data>') };
    }
    // google_sheets: upsert بالمفتاح — نقرا العمود الأول، ونحدّث الموجود ونضيف الجديد
    const tk = await token();
    const last = colLetter(Math.max(Object.keys(cfg.columns).length, 1));
    const cur = await request({ method: 'GET', host: 'sheets.googleapis.com', path: '/v4/spreadsheets/' + encodeURIComponent(cfg.spreadsheet_id) + '/values/' + encodeURIComponent(a1(cfg.tab, 'A1', last + '20000')) + '?majorDimension=ROWS', headers: { Authorization: 'Bearer ' + tk } });
    const grid = (cur && cur.values) || [];
    const head = (grid[0] || []).map(str);
    const want = t.header.map(str);
    const headerOk = want.every((h, i) => head[i] === h);
    if (!headerOk && grid.length) {
      // عناوين مختلفة = مانكتبش في مكان مش بتاعنا. فشل صريح بدل تخريب الشيت.
      return { ok: false, code: 'HEADER_MISMATCH', note: 'عناوين الأعمدة في التاب مش مطابقة للخريطة: ' + JSON.stringify({ sheet: head.slice(0, want.length), want }), rows_in: t.rows_in };
    }
    const rowOf = new Map();
    grid.slice(1).forEach((r, i) => { const k = str(r[0]); if (k) rowOf.set(k, i + 2); });
    const updates = [], appends = [];
    t.body.forEach((cells, i) => {
      const k = t.keys[i];
      if (rowOf.has(k)) updates.push({ range: a1(cfg.tab, 'A' + rowOf.get(k), last + rowOf.get(k)), values: [cells] });
      else appends.push(cells);
    });
    const calls = [];
    if (updates.length) calls.push(request({ method: 'POST', host: 'sheets.googleapis.com', path: '/v4/spreadsheets/' + encodeURIComponent(cfg.spreadsheet_id) + '/values:batchUpdate', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' } }, JSON.stringify({ valueInputOption: 'RAW', data: updates })));
    if (appends.length) calls.push(request({ method: 'POST', host: 'sheets.googleapis.com', path: '/v4/spreadsheets/' + encodeURIComponent(cfg.spreadsheet_id) + '/values/' + encodeURIComponent(a1(cfg.tab, 'A1', last + '1')) + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' } }, JSON.stringify({ values: appends })));
    await Promise.all(calls);
    return { ok: true, code: 'SHEETS_OK', written: updates.length + appends.length, updated: updates.length, appended: appends.length, duplicates: t.duplicates, rows_in: t.rows_in };
  },
  async pull(cfg) {
    if (cfg.provider === 'memory') { const t = memStore[cfg.name] || { header: [], body: [] }; return { ok: true, code: 'MEMORY_OK', grid: [t.header].concat(t.body) }; }
    if (cfg.provider === 'csv') {
      const file = path.join(D.DATA_DIR, 'sheet-out', cfg.name + '.csv');
      if (!fs.existsSync(file)) return { ok: false, code: 'NO_FILE', note: 'مفيش ملف مزامنة لسه' };
      const grid = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => l.slice(1, -1).split('","').map((x) => x.replace(/""/g, '"')));
      return { ok: true, code: 'CSV_OK', grid };
    }
    const tk = await token();
    const last = colLetter(Math.max(Object.keys(cfg.columns).length, 1));
    const cur = await request({ method: 'GET', host: 'sheets.googleapis.com', path: '/v4/spreadsheets/' + encodeURIComponent(cfg.spreadsheet_id) + '/values/' + encodeURIComponent(a1(cfg.tab, 'A1', last + '20000')) + '?majorDimension=ROWS', headers: { Authorization: 'Bearer ' + tk } });
    return { ok: true, code: 'SHEETS_OK', grid: (cur && cur.values) || [] };
  },
};

// ---- الواجهة العامة ----
async function push(name, rows, opts) {
  ensure();
  const cfg = get(name);
  const o = opts || {};
  if (!cfg) { log({ connector: str(name), direction: 'push', ok: false, rows_in: Array.isArray(rows) ? rows.length : 0, code: 'NO_CONNECTOR', error: 'مفيش موصّل بهذا الاسم', by_user: o.by }); return { ok: false, code: 'NO_CONNECTOR', note: 'مفيش موصّل باسم ' + str(name), connector: str(name) }; }
  if (!Array.isArray(rows)) return { ok: false, code: 'NO_ROWS', note: 'الدفعة لازم تكون قايمة صفوف', connector: cfg.name };
  if (rows.length > MAX_ROWS) return { ok: false, code: 'TOO_MANY', note: 'الحد ' + MAX_ROWS + ' صف في الدفعة', connector: cfg.name };
  try {
    const r = await TRANSPORT.push(cfg, rows);
    log({ connector: cfg.name, direction: 'push', ok: r.ok, rows_in: r.rows_in || rows.length, rows_written: r.written || 0, duplicates: r.duplicates || 0, code: r.code, error: r.note, by_user: o.by });
    return Object.assign({ connector: cfg.name }, r);
  } catch (e) {
    const code = e.code || ('HTTP_' + (e.status || 0));
    log({ connector: cfg.name, direction: 'push', ok: false, rows_in: rows.length, code, error: e.message, by_user: o.by });
    return { ok: false, connector: cfg.name, code, note: String(e && e.message || e) };
  }
}
async function pull(name, opts) {
  ensure();
  const cfg = get(name);
  const o = opts || {};
  if (!cfg) return { ok: false, code: 'NO_CONNECTOR', note: 'مفيش موصّل باسم ' + str(name) };
  try {
    const r = await TRANSPORT.pull(cfg);
    if (!r.ok) { log({ connector: cfg.name, direction: 'pull', ok: false, code: r.code, error: r.note, by_user: o.by }); return Object.assign({ connector: cfg.name }, r); }
    const mapped = fromSheetRows(cfg, r.grid);
    log({ connector: cfg.name, direction: 'pull', ok: true, rows_in: mapped.rows.length, rows_written: 0, code: r.code, by_user: o.by });
    return { ok: true, connector: cfg.name, code: r.code, rows: mapped.rows, missing_columns: mapped.missing_columns };
  } catch (e) {
    const code = e.code || ('HTTP_' + (e.status || 0));
    log({ connector: cfg.name, direction: 'pull', ok: false, code, error: e.message, by_user: o.by });
    return { ok: false, connector: cfg.name, code, note: String(e && e.message || e) };
  }
}
/* جاهزية الموصّل — بتُستخدم كاختبار حقيقي في غرفة القيادة (T-0843) */
async function probe(name) {
  ensure();
  const cfg = get(name);
  if (!cfg) return { ok: false, code: 'NO_CONNECTOR', note: 'مفيش موصّل باسم ' + str(name) };
  const v = validate(Object.assign({ name: cfg.name }, cfg));
  if (!v.ok) return { ok: false, code: v.code, note: v.note };
  if (cfg.provider === 'google_sheets' && !creds()) return { ok: false, code: 'NO_CREDENTIALS', note: 'اعتماد جوجل مش مضبوط على السيرفر' };
  try {
    const r = await TRANSPORT.pull(cfg);
    if (!r.ok) return { ok: false, code: r.code, note: r.note };
    const mapped = fromSheetRows(cfg, r.grid);
    if (mapped.missing_columns.length) return { ok: false, code: 'MISSING_COLUMNS', note: 'أعمدة ناقصة في التاب: ' + mapped.missing_columns.join(' · ') };
    return { ok: true, code: 'SHEET_OK', rows: mapped.rows.length };
  } catch (e) { return { ok: false, code: e.code || ('HTTP_' + (e.status || 0)), note: String(e && e.message || e) }; }
}
function recentLog(limit) {
  ensure();
  const n = Math.min(Math.max(Number(limit) || 50, 1), 200);
  return D.db.prepare('SELECT * FROM sheet_sync_log ORDER BY id DESC LIMIT ?').all(n);
}

/* الدفع الفعلي للشيت من مسار التصدير (بحساب محمد) — بيسجّل نفسه هنا عشان الشاشة تعرف تعرض آخر مزامنة حقيقية */
function markExported(name, rows, opts) {
  const o = opts || {};
  log({ connector: str(name) || 'command_room', direction: 'export', ok: o.ok !== false, rows_in: Number(rows) || 0, rows_written: Number(o.written != null ? o.written : rows) || 0, code: o.code || 'EXPORT_OK', error: o.note || null, by_user: o.by });
  return { ok: true, connector: str(name) || 'command_room' };
}

// ---- راوتر /api/sheetsync ----
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'sheetsync') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول الأول');
  const CR = require('./commandroom');
  const seg = p.slice(1);

  if (!seg.length && method === 'GET') { if (!CR.gate(u, 'view')) throw forbid('مفيش صلاحية'); return send(res, 200, { connectors: list() }), true; }
  if (seg[0] === 'connectors' && method === 'GET') { if (!CR.gate(u, 'view')) throw forbid('مفيش صلاحية'); return send(res, 200, { connectors: list() }), true; }
  if (seg[0] === 'connectors' && method === 'POST') {
    if (!CR.gate(u, 'config')) throw forbid('إعداد الموصّل للمالك أو التنفيذي');
    const b = (await readBody(req, 20000)) || {};
    const cfg = save(b, str(u.username));
    return send(res, 200, { ok: true, connector: cfg }), true;
  }
  if (seg[0] === 'connectors' && seg[1] && method === 'DELETE') {
    if (!CR.gate(u, 'config')) throw forbid('إعداد الموصّل للمالك أو التنفيذي');
    remove(seg[1], str(u.username));
    return send(res, 200, { ok: true }), true;
  }
  if (seg[0] === 'probe' && seg[1] && method === 'GET') { if (!CR.gate(u, 'view')) throw forbid('مفيش صلاحية'); const r = await probe(seg[1]); return send(res, r.ok ? 200 : 502, r), true; }
  if (seg[0] === 'pull' && seg[1] && method === 'POST') {
    if (!CR.gate(u, 'sync')) throw forbid('السحب من الشيت للمالك أو التنفيذي أو مراجع القسم');
    const r = await pull(seg[1], { by: str(u.username) });
    return send(res, r.ok ? 200 : 502, r), true;
  }
  if (seg[0] === 'exported' && method === 'POST') {
    if (!CR.gate(u, 'sync')) throw forbid('تسجيل مزامنة الشيت للمالك أو التنفيذي أو مراجع القسم');
    const b = (await readBody(req, 10000)) || {};
    return send(res, 200, markExported(b.connector, b.rows, { ok: b.ok !== false, written: b.written, code: b.code, note: b.note, by: str(u.username) })), true;
  }
  if (seg[0] === 'log' && method === 'GET') { if (!CR.gate(u, 'view')) throw forbid('مفيش صلاحية'); return send(res, 200, { rows: recentLog(Number(Object.fromEntries(new URL(req.url, 'http://x').searchParams).limit) || 50) }), true; }
  throw nf('مسار غير معروف في موصّل الشيت');
}

module.exports = { route, ensure, list, get, save, remove, validate, push, pull, probe, recentLog, markExported, toSheetRows, fromSheetRows, PROVIDERS, MAX_ROWS, _mem: memStore, _resetToken: () => { _tok = { v: null, exp: 0 }; } };
