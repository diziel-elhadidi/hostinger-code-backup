'use strict';
// 2026-12-15 (قرار محمد عبر main): تصفير التشغيلي فقط — المرجعي يبقى.
// قرارات 2026-12-15 01:42: الليدز وعروض الأسعار وتسجيلات الموقع تفضل · المستندات تتصدّر ثم تتمسح ·
// الترقيم التشغيلي يبدأ من 1 (ما عدا TASK/ASN/DEC) · حسابات البوابة والسواقين تتمسح مع أطرافها.
// المسار: نسخة احتياطية إجبارية → تصدير إجباري → تصفير جوه معاملة (لقطة + صف delete لكل صف) → تصفير الترقيم
// → فحص تشغيل → تقرير JSON + صف action_log واحد. لا تصفير إن كان هناك جدول غير مصنّف فيه صفوف.
const fs = require('fs'), path = require('path'), https = require('https');
const D = require('./db');
const AL = require('./actionlog');
const GATE = require('./wipegate');   // UJ-ADMIN-09: بوابة التأكيد المزدوج (موديول نقي)

const ID = 'wipe-ops-2026-12-15';
const CONFIRM = GATE.CONFIRM_TOKEN;   // UJ-ADMIN-09: مصدر واحد للتوكن (wipegate.js)

// مرجعي: إعدادات وأنواع وأماكن وتراخيص وأدوار وحسابات موظفين + الليدز والكوتيشنز وتسجيلات الموقع (قرار محمد)
const REFERENCE = ['settings', 'ui_lists', 'axle_configs', 'trailer_types', 'cargo_types', 'cargo_trailers', 'cargo_safety',
  'places', 'geo_city', 'geo_places', 'place_geo', 'geo_crossing', 'geo_alias', 'geo_nocoords', 'geo_cache', 'place_distances', 'place_docs', 'client_places',
  'lic_services', 'lic_settings', 'gl_accounts', 'dept', 'dept_owners', 'dept_staff', 'dept_party', 'perm_grant', 'perm_shadow',
  'features', 'feature_proofs', 'guide_steps', 'contract_templates', 'check_rules', 'fx_rates', 'plan_weights', 'price_calibration', 'auto_rules',
  'app_items', 'app_stages', 'apps', 'app_builds', 'signup_docs', 'legal_docs', 'employees', 'users', 'agents_meta',
  'leads', 'sales_quotes', 'sales_places', 'interactions', 'signups', 'signup_requests',
  'sessions', 'login_otp', 'trusted_devices', 'registered_devices', 'device_platforms', 'webauthn_chal', 'admin_login_log',
  'api_keys', 'api_idem', 'api_hook_log', 'api_audit', 'secrets_registry', 'secret_access_log', 'sec_confirm', 'sec_platforms', 'hq_grants',
  'action_log', 'audit', 'fin_audit', 'deleted_rows', 'alog_failures', 'backup_auto', 'backup_last_saved', 'backup_log',
  'seq', 'ref_seq', 'code_seq', 'driver_code_seq', 'bol_counters', 'invoice_counters', 'nlog', 'site_events', 'guide_events', 'user_guide_state',
  'prayer_sent', 'rate_hits', 'chg_tmp', 'dash_sample', 'room_log', 'demo_hidden', 'demo_pref', 'push_keys', 'push_tokens', 'agent_alias',
  'dev_plan', 'dev_plan_phases', 'dev_plan_proof', 'dev_plan_log', 'dev_plan_hist', 'dev_plans', 'dev_defects', 'dev_docs',
  'decisions', 'sys_decisions', 'dec_proofs', 'proj_tasks', 'projects', 'task', 'task_assign', 'tasks', 'landing_files', 'landing_snaps'];

// تشغيلي: بيتصفر بالكامل (لقطة + صف delete لكل صف قبل الحذف)
const OPS = ['operations', 'op_stage_events', 'offers', 'offer_prices', 'price_log', 'price_suggestions', 'price_calibration_log',
  'drivers', 'driver_unlinks', 'trucks', 'trailers', 'parties', 'agents', 'custody', 'invoices', 'installment_offers', 'installment_plans',
  'installment_schedule', 'gl_entries', 'gl_lines', 'bank_accounts', 'bank_statements', 'bank_statement_lines', 'fuel_wallets',
  'owner_accounts', 'supplier_quotes', 'supplier_change_requests', 'bols', 'bol_versions', 'fin_permits', 'license_alert_log',
  'referral_log', 'dz_requests', 'dz_request_events', 'notifications', 'agent_notifications', 'auto_log', 'auto_sent', 'attachments', 'track_links', 'translit_cache',
  'documents', 'doc_text', 'doc_point', 'doc_decision', 'document_access', 'document_sections', 'document_variants', 'file_entries', 'file_groups'];

// مسح بشرط (لا الجدول كله): قرار محمد — حسابات البوابة والسائقين تُمحى مع أطرافها وسائقيها
const PURGE_BY = [{ table: 'users', where: "role IN ('portal','driver')", label: 'حسابات البوابة والسواقين' }];

const PENDING = [];

// الترقيم التشغيلي يبدأ من 1 — ما عدا TASK/ASN/DEC (قرار محمد)
const SEQ_RESET = [
  { table: 'ref_seq', keep: [], label: 'client/driver/supplier' },
  { table: 'bol_counters', keep: [], label: 'bol/seal' },
  { table: 'invoice_counters', keep: [], label: 'invoice' },
  { table: 'code_seq', keep: [], label: 'code_seq' },
  { table: 'driver_code_seq', keep: [], label: 'driver_code_seq' },
  { table: 'seq', keep: ['TASK', 'ASN', 'DEC'], label: 'seq (ما عدا TASK/ASN/DEC)' }
];

const TRIGGERS = [['price_log', 'price_log_no_delete', "CREATE TRIGGER IF NOT EXISTS price_log_no_delete BEFORE DELETE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;"],
                  ['audit', 'audit_no_delete', "CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;"]];

const EXPORT_TABLES = ['drivers', 'trucks', 'trailers', 'parties', 'agents', 'operations', 'op_stage_events', 'offers', 'offer_prices', 'custody', 'invoices',
  'documents', 'doc_text', 'document_access', 'file_entries', 'file_groups', 'attachments', 'notifications', 'dz_requests', 'bols', 'ledger'];

const has = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const count = (t) => (has(t) ? D.db.prepare('SELECT COUNT(*) n FROM "' + t + '"').get().n : null);
const stamp = () => D.now().replace(/[^0-9]/g, '').slice(0, 14);

function plan() {
  const all = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
  const out = { reference: [], ops: [], pending: [], unclassified: [] };
  for (const t of all) {
    const n = count(t);
    const grp = REFERENCE.indexOf(t) >= 0 ? 'reference' : (OPS.indexOf(t) >= 0 ? 'ops' : (PENDING.indexOf(t) >= 0 ? 'pending' : 'unclassified'));
    if (grp === 'unclassified' && !n) continue;
    out[grp].push({ t: t, n: n });
  }
  const sum = (a) => a.reduce((x, y) => x + (y.n || 0), 0);
  const purges = PURGE_BY.map(p => ({ table: p.table, label: p.label, n: D.db.prepare('SELECT COUNT(*) c FROM "' + p.table + '" WHERE ' + p.where).get().c }));
  const blocking = out.unclassified.filter(r => r.n > 0).map(r => r.t + '=' + r.n)
    .concat(out.pending.filter(r => r.n > 0).map(r => 'قرار:' + r.t + '=' + r.n));
  return { reference: out.reference, ops: out.ops.filter(r => r.n > 0), pending: out.pending.filter(r => r.n > 0),
    unclassified: out.unclassified, opsRows: sum(out.ops), purges: purges, blocking: blocking, referenceRows: sum(out.reference) };
}

function backupNow(tag) {
  const dir = path.join(D.DATA_DIR, 'backups'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); try { fs.chmodSync(dir, 0o700); } catch (e) { }
  const f = path.join(dir, tag + '-' + stamp() + '.db');
  D.db.exec("VACUUM INTO '" + f.replace(/'/g, "''") + "'"); try { fs.chmodSync(f, 0o600); } catch (e) { }
  const ok = fs.existsSync(f) && fs.statSync(f).size > 1024 * 1024;
  let integrity = null;
  try { integrity = D.db.prepare('PRAGMA integrity_check').get(); } catch (e) { integrity = { error: e.message }; }
  return { file: f, size: ok ? fs.statSync(f).size : 0, ok: ok, integrity: integrity };
}

// ---- تصدير إجباري قبل المسح: JSON لكل جدول تشغيلي + CSV للأساسيات + نسخة كاملة من ملفات المستندات ----
function csvOf(rows, cols) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const head = cols.join(',');
  return '\ufeff' + head + '\n' + rows.map(r => cols.map(c => esc(r[c])).join(',')).join('\n') + '\n';
}
function exportAll(tag) {
  const dir = path.join(D.DATA_DIR, 'exports', tag + '-' + stamp());
  fs.mkdirSync(dir, { recursive: true });
  const man = { at: D.now(), dir: dir, tables: {}, files: {}, csv: {}, errors: [] };
  for (const t of EXPORT_TABLES) {
    if (!has(t)) continue;
    try {
      const rows = D.db.prepare('SELECT * FROM "' + t + '"').all();
      fs.writeFileSync(path.join(dir, t + '.json'), JSON.stringify(rows, null, 0));
      man.tables[t] = rows.length;
    } catch (e) { man.errors.push(t + ': ' + e.message); }
  }
  for (const [t, cols] of [['drivers', ['code', 'name', 'name_ar', 'name_en', 'phone', 'national_id', 'license_no', 'license_exp', 'status', 'notes']],
                           ['trucks', ['code', 'head_plate', 'type', 'brand', 'model', 'year', 'tons', 'owner1', 'owner_name', 'owner_phone', 'agent', 'status']],
                           ['parties', ['code', 'name', 'kind', 'phone', 'address', 'status']],
                           ['trailers', ['code', 'type', 'head_plate', 'tons', 'owner1', 'status']],
                           ['operations', ['code', 'status', 'driver', 'truck', 'from_place', 'to_place', 'start_date', 'delivery_date']]]) {
    if (!has(t)) continue;
    try {
      const rows = D.db.prepare('SELECT * FROM "' + t + '"').all();
      const real = cols.filter(c => rows.length ? Object.prototype.hasOwnProperty.call(rows[0], c) : true);
      fs.writeFileSync(path.join(dir, t + '.csv'), csvOf(rows, real));
      man.csv[t] = rows.length;
    } catch (e) { man.errors.push('csv ' + t + ': ' + e.message); }
  }
  // ملفات المستندات: نسخة + بصمات
  const src = path.join(D.DATA_DIR, 'files');
  const dst = path.join(dir, 'files');
  fs.mkdirSync(dst, { recursive: true });
  let n = 0, bytes = 0;
  const rows = [];
  try {
    for (const f of fs.readdirSync(src)) {
      const s = path.join(src, f);
      let st; try { st = fs.statSync(s); } catch (e) { continue; }
      if (!st.isFile()) continue;
      fs.copyFileSync(s, path.join(dst, f));
      const sha = require('crypto').createHash('sha256').update(fs.readFileSync(s)).digest('hex');
      rows.push({ file: f, size: st.size, sha256: sha });
      n++; bytes += st.size;
    }
    fs.writeFileSync(path.join(dir, 'files-manifest.json'), JSON.stringify(rows, null, 1));
    fs.writeFileSync(path.join(dir, 'files-manifest.csv'), csvOf(rows, ['file', 'size', 'sha256']));
  } catch (e) { man.errors.push('files: ' + e.message); }
  man.files = { count: n, bytes: bytes };
  try {
    fs.writeFileSync(path.join(dir, 'README.txt'),
      'نسخة ما قبل التصفير — ' + D.now() + '\n' +
      'المجلد: ' + dir + '\n' +
      'جداول JSON: ' + Object.keys(man.tables).join(', ') + '\n' +
      'CSV: ' + Object.keys(man.csv).join(', ') + '\n' +
      'ملفات المستندات: ' + n + ' ملف (' + bytes + ' بايت) + files-manifest.json بالبصمات\n' +
      'الاسترجاع: الصفوف من JSON، والملفات من مجلد files بنفس الاسم المخزّن.\n');
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(man, null, 1));
  } catch (e) { man.errors.push('manifest: ' + e.message); }
  man.ok = man.errors.length === 0 && n >= 0;
  return man;
}

function httpProbe(url, cookie) {
  return new Promise((resolve) => {
    const req = https.get(url, { timeout: 8000, headers: cookie ? { Cookie: cookie, 'X-Requested-With': 'app' } : {} }, (res) => {
      let b = ''; res.on('data', (d) => { if (b.length < 2000) b += d; }); res.on('end', () => resolve({ url: url, code: res.statusCode, sample: b.slice(0, 120) }));
    });
    req.on('timeout', () => { try { req.destroy(); } catch (e) { } resolve({ url: url, code: 0, sample: 'timeout' }); });
    req.on('error', (e) => resolve({ url: url, code: 0, sample: String(e.message || e).slice(0, 120) }));
  });
}

async function smoke() {
  const base = 'https://dashboard.diziel.app';
  const res = [];
  for (const u of ['/', '/api/public/stats']) res.push(await httpProbe(base + u));
  let probe = null;
  try {
    const u = D.db.prepare("SELECT id, username, role FROM users WHERE role IN ('owner','admin') ORDER BY id LIMIT 1").get();
    if (u) {
      const tok = require('crypto').randomBytes(24).toString('hex');
      D.db.prepare('INSERT INTO sessions(token,user_id,expires,created,last_seen,demo) VALUES(?,?,?,?,?,0)')
        .run(tok, u.id, Date.now() + 10 * 60 * 1000, new Date().toISOString(), new Date().toISOString());
      probe = { token: tok, user: u.username };
      for (const u2 of ['/api/operations', '/api/drivers', '/api/trucks', '/api/parties', '/api/me']) res.push(await httpProbe(base + u2, 'sid=' + tok));
    }
  } catch (e) { res.push({ url: 'probe-session', code: 0, sample: 'session: ' + e.message }); }
  let roles = null;
  try { const P = require('./perms'); roles = { depts: P.depts().length, unregistered: (P.unregistered() || []).length, isOwner: !!P.isOwner(1) }; } catch (e) { roles = { error: e.message }; }
  const counts = { users: count('users'), employees: count('employees'), drivers: count('drivers'), trucks: count('trucks'), parties: count('parties'), operations: count('operations'), places: count('places'), lic_services: count('lic_services'), leads: count('leads') };
  if (probe) { try { AL.purgeRows('sessions', [D.db.prepare('SELECT * FROM sessions WHERE token=?').get(probe.token)], { reason: 'جلسة فحص بعد التصفير' }); } catch (e) { try { D.db.prepare('DELETE FROM sessions WHERE token=?').run(probe.token); } catch (e2) { } } }
  return { http: res, roles: roles, counts: counts };
}

function resetSeq() {
  const out = [];
  for (const s of SEQ_RESET) {
    if (!has(s.table)) { out.push({ table: s.table, skipped: 'no table' }); continue; }
    const cols = D.db.prepare('PRAGMA table_info("' + s.table + '")').all().map(c => c.name);
    const keyCol = cols.includes('prefix') ? 'prefix' : cols.includes('kind') ? 'kind' : cols.includes('key') ? 'key' : cols.includes('scope') ? 'scope' : null;
    try {
      const rows = D.db.prepare('SELECT * FROM "' + s.table + '"').all();
      const kill = rows.filter(r => !keyCol || s.keep.indexOf(String(r[keyCol])) < 0);
      const res = AL.purgeRows(s.table, kill, { why: 'تصفير الترقيم التشغيلي — قرار محمد 2026-12-15 (يبدأ من 1)' });
      out.push({ table: s.table, deleted: res.deleted, kept: rows.length - kill.length, key: keyCol });
    } catch (e) { out.push({ table: s.table, error: e.message }); }
  }
  return out;
}

function dryRun() {
  const p = plan();
  return { id: ID, mode: 'dry', opsTables: p.ops.length, opsRows: p.opsRows, referenceRows: p.referenceRows, purges: p.purges, blocking: p.blocking, ops: p.ops };
}

async function run(opts) {
  if (String(process.env.DIZIEL_ALLOW_WIPE || '') !== '1' && !opts.allow) throw new Error('wipeops refused: explicit order only (DIZIEL_ALLOW_WIPE=1 with --confirm=... · أو مسار الـAPI بعد التأكيد المزدوج)');
  opts = opts || {};
  if (opts.confirm !== CONFIRM) throw new Error('توكن التأكيد خطأ — لا تصفير');
  const done = (D.getSettings().wipe_done || []);
  if (done.indexOf(ID) >= 0 && !opts.force) return { ran: false, why: 'already done' };
  const p = plan();
  if (p.blocking.length) throw new Error('فيه جداول غير محسومة: ' + p.blocking.join(', '));
  const bk = backupNow('before-wipe');
  if (!bk.ok) throw new Error('النسخة الاحتياطية فشلت — لا مسح');
  const exp = exportAll('pre-wipe');
  if (!exp.ok) throw new Error('التصدير فشل — لا مسح: ' + exp.errors.join('; '));
  const before = {}; for (const r of p.ops) before[r.t] = r.n;
  const wiped = []; const purged = [];
  D.db.exec('PRAGMA foreign_keys=OFF');
  try {
    for (const tg of TRIGGERS) { try { D.db.exec('DROP TRIGGER IF EXISTS ' + tg[1]); } catch (e) { } }
    D.tx(() => {
      for (const r of p.ops) {
        try { const res = D.wipeTable(r.t, { reason: 'تصفير التشغيلي — قرار محمد 2026-12-15', by: 'system:wipeops' }); wiped.push({ t: r.t, before: r.n, deleted: res.deleted }); }
        catch (e) { wiped.push({ t: r.t, before: r.n, error: e.message }); }
      }
      for (const g of PURGE_BY) {
        try {
          const rows = D.db.prepare('SELECT * FROM "' + g.table + '" WHERE ' + g.where).all();
          const res = AL.purgeRows(g.table, rows, { why: 'تصفير التشغيلي — ' + g.label + ' (قرار محمد 2026-12-15)' });
          purged.push({ table: g.table, label: g.label, before: rows.length, deleted: res.deleted });
        } catch (e) { purged.push({ table: g.table, error: e.message }); }
      }
    });
  } finally {
    for (const tg of TRIGGERS) { try { D.db.exec(tg[2]); } catch (e) { } }
    D.db.exec('PRAGMA foreign_keys=ON');
  }
  const seq = resetSeq();
  // ملفات المستندات والمرفقات على القرص (بعد التصدير)
  let filesGone = 0, fileErr = [];
  try {
    const dir = path.join(D.DATA_DIR, 'files');
    for (const f of fs.readdirSync(dir)) {
      const s = path.join(dir, f);
      try { const st = fs.statSync(s); if (!st.isFile()) continue; const r = AL.purgeFile(s, 'تصفير المستندات — نسخة مصدّرة في ' + exp.dir); if (r && r.deleted) filesGone++; } catch (e) { fileErr.push(f + ': ' + e.message); }
    }
  } catch (e) { fileErr.push(String(e.message)); }
  const after = {}; for (const t of Object.keys(before)) after[t] = count(t);
  const sm = await smoke();
  const report = { id: ID, at: D.now(), backup: bk, export: { dir: exp.dir, tables: exp.tables, csv: exp.csv, files: exp.files, errors: exp.errors }, wiped: wiped, purged: purged, seq: seq, filesDeleted: filesGone, fileErrors: fileErr, after: after, smoke: sm, opsRowsBefore: p.opsRows };
  const rf = path.join(D.DATA_DIR, 'backups', 'wipe-report-' + Date.now().toString(36) + '.json');
  try { fs.writeFileSync(rf, JSON.stringify(report, null, 1)); } catch (e) { }
  try {
    AL.log({ action: 'security_wipe', entity: 'system', entity_id: ID, detail: 'تصفير التشغيلي فقط: ' + p.opsRows + ' صف في ' + p.ops.length + ' جدول + ' + purged.map(x => x.label).join('/') + '. نسخة: ' + bk.file + '. تصدير: ' + exp.dir + '. تقرير: ' + rf, username: 'system:wipeops', role: 'system', surface: 'script', ip: '-', request_id: ID });
    D.setSetting('wipe_done', done.concat([ID]));
  } catch (e) { }
  return report;
}


// ---------- UJ-ADMIN-09 (٢١ ديسمبر ٢٠٢٦): مسار الـAPI ----------
// GET  /api/wipeops  → معاينة بس (dryRun): عدد الجداول والصفوف اللي هتتصفر + الجداول اللي مش محسومة.
// POST /api/wipeops  → تنفيذ. مدير النظام + كلمة مروره + التوكن + العبارة العربية، وتدقيق قبل وبعد.
// المسار ده مش بديل عن الحارس اللي جوه run(): run() لسه بيرفض لوحده من غير opts.allow،
// والـallow مش بيتحط غير بعد ما GATE.check يعدّي.
async function route(ctx) {
  const { p, method, u, send, readBody, forbid, bad } = ctx;
  if (!p || p[0] !== 'wipeops') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (String(u.role) !== 'admin') throw forbid('تصفير بيانات التشغيل لمدير النظام فقط');
  if (method === 'GET' && !p[1]) { send(ctx.res, 200, dryRun()); return true; }
  if (method === 'POST' && !p[1]) {
    const b = (await readBody(ctx.req)) || {};
    let reauthOk = false;
    try { if (typeof ctx.reauth === 'function') { ctx.reauth(u, b); reauthOk = true; } } catch (e) { reauthOk = false; }
    const g = GATE.check(u, b, reauthOk);
    try { D.audit(u.username, g.ok ? 'wipeops_start' : 'wipeops_refused', 'system', ID, { why: g.ok ? 'confirmed' : g.msg }); } catch (e) {}
    if (!g.ok) { if (g.status === 403) throw forbid(g.msg); throw bad(g.msg); }
    let rep;
    try { rep = await run({ confirm: b.confirm, allow: true }); }
    catch (e) { try { D.audit(u.username, 'wipeops_failed', 'system', ID, { why: String((e && e.message) || e).slice(0, 200) }); } catch (_) {} throw bad(String((e && e.message) || e)); }
    try { D.audit(u.username, 'wipeops_done', 'system', ID, { opsRowsBefore: rep.opsRowsBefore, tables: (rep.wiped || []).length, files: rep.filesDeleted }); } catch (e) {}
    send(ctx.res, 200, { ok: true, id: rep.id, at: rep.at, backup: (rep.backup || {}).file || null, export: (rep.export || {}).dir || null, wiped: rep.wiped, purged: rep.purged, seq: rep.seq, after: rep.after, report_file: rep.report_file || null });
    return true;
  }
  return false;
}

module.exports = { route: route, ID: ID, CONFIRM: CONFIRM, REFERENCE: REFERENCE, OPS: OPS, PENDING: PENDING, PURGE_BY: PURGE_BY, SEQ_RESET: SEQ_RESET,
  plan: plan, dryRun: dryRun, run: run, backupNow: backupNow, exportAll: exportAll, smoke: smoke, resetSeq: resetSeq };

if (require.main === module) {
  const a = process.argv.slice(2);
  const mode = a[0] || '--dry';
  (async () => {
    if (mode === '--dry') console.log(JSON.stringify(dryRun(), null, 1));
    else if (mode === '--backup') console.log(JSON.stringify(backupNow('before-wipe'), null, 1));
    else if (mode === '--export') console.log(JSON.stringify(exportAll('pre-wipe'), null, 1));
    else if (mode === '--smoke') console.log(JSON.stringify(await smoke(), null, 1));
    else if (mode === '--run') { const c = a.find(x => x.indexOf('--confirm=') === 0); console.log(JSON.stringify(await run({ confirm: c ? c.slice(10) : '' }), null, 1)); }
    else console.log('usage: --dry | --backup | --export | --smoke | --run --confirm=TOKEN');
  })().catch(e => { console.error('ERR', e.message); process.exit(1); });
}
