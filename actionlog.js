'use strict';
// سجل الإجراءات (GOV-003) — 2026-12-11
// جدول append-only + عرض موحّد في خط زمني واحد مع audit و dash_events.
// لا UPDATE ولا DELETE على الجدول (تريجرات تمنعها)، ولا تعديل لأي جدول موجود.

const D = require('./db');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 200);

const DDL = [
  `CREATE TABLE IF NOT EXISTS action_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    at          TEXT NOT NULL,
    user_id     INTEGER,
    username    TEXT,
    role        TEXT,
    ip          TEXT,
    surface     TEXT NOT NULL,
    action      TEXT NOT NULL,
    entity      TEXT,
    entity_id   TEXT,
    item_code   TEXT,
    output_ref  TEXT,
    before_json TEXT,
    after_json  TEXT,
    detail      TEXT,
    request_id  TEXT,
    ok          INTEGER NOT NULL DEFAULT 1,
    err         TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS action_log_at ON action_log(at DESC)',
  'CREATE INDEX IF NOT EXISTS action_log_user ON action_log(username, at DESC)',
  'CREATE INDEX IF NOT EXISTS action_log_item ON action_log(item_code, at DESC)',
  'CREATE INDEX IF NOT EXISTS action_log_entity ON action_log(entity, entity_id, at DESC)',
  `CREATE TABLE IF NOT EXISTS alog_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, action TEXT, entity TEXT, entity_id TEXT, err TEXT)`,
  'CREATE INDEX IF NOT EXISTS alog_failures_at ON alog_failures(at DESC)',
  `CREATE TRIGGER IF NOT EXISTS action_log_no_upd BEFORE UPDATE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END`,
  `CREATE TRIGGER IF NOT EXISTS action_log_no_del BEFORE DELETE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END`,
];
function ensure() { for (const s of DDL) { try { D.db.exec(s); } catch (e) { if (!/already exists/i.test(String(e && e.message))) console.error('action_log DDL:', e.message); } } }
ensure();


// 2026-12-14 (main): كل صف تدقيق يجب أن يكون قابلًا للتحقق — لا before/after فارغين.
// إن لم يكن الحدث يحمل صورة، نأخذها من القاعدة؛ وإن كان الصف كبيرًا نخزّن بصمة sha256 بدل القص.
function snapEntity(entity, id) {
  try {
    const t = String(entity || '');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(t)) return null;
    if (!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)) return null;
    const cols = D.db.prepare(`PRAGMA table_info("${t}")`).all().map(c => c.name);
    const key = cols.includes('code') ? 'code' : (cols.includes('id') ? 'id' : null);
    if (!key) return null;
    return D.db.prepare(`SELECT * FROM "${t}" WHERE "${key}"=?`).get(id) || null;
  } catch (e) { return null; }
}
function packJson(v) {
  if (v == null) return null;
  let s; try { s = JSON.stringify(v); } catch (e) { return null; }
  if (s.length <= 8000) return s;
  return JSON.stringify({ _sha256: crypto.createHash('sha256').update(s).digest('hex'), _bytes: s.length, _head: s.slice(0, 2000) });
}

// AL.log — التسجيل نفسه. أي خطأ هنا لا يجوز أن يعطّل الإجراء الأصلي.
function log(o) {
  try {
    const st = D.reqCtx.getStore() || {};
    const at = o.at || nowIso();
    const _act = clean(o.action || 'unknown', 40);
    const _rid = clean(o.request_id || st.rid || '', 60) || ('auto-' + Date.now().toString(36) + '-' + crypto.randomBytes(2).toString('hex'));
    let _geoTag = '';
    try {
      const _G = require('./geoproof'); const _g = _G.current();
      const _extRole = ['portal', 'driver', 'agent', 'applicant'].includes(String((_g && _g.role) || o.role || ''));
      if (_g && !_extRole && _g.geo && _g.geo.status === 'recorded' && o.entity && o.entity_id != null && !/^(list|read|screen)/.test(_act)) {
        const _rec = _G.record({ geo: _g.geo, request_id: _rid, user_id: o.user_id != null ? o.user_id : ((_g && _g.uid) != null ? _g.uid : st.uid), username: clean(o.username || (_g && _g.user) || st.user || '', 80) || 'system:script', role: clean(o.role || (_g && _g.role) || st.role || '', 40) || 'system', entity: o.entity, entity_id: o.entity_id, action: _act, ip: clean(o.ip || st.ip || '', 60) || '-', ua: _g.ua });
        if (_rec && _rec.ok) { _geoTag = ' · geo=1'; if (_rec.skew != null && Math.abs(_rec.skew) > 300000) _geoTag += ' · geo_ts_skew=' + Math.round(_rec.skew / 1000) + 's'; }
      } else if (_g && (_g.status === 'skipped' || _g.status === 'invalid') && o.entity && o.entity_id != null && !/^(list|read|screen)/.test(_act)) { _geoTag = ' · geo=0'; }
    } catch (e) {}
    // DEF-SECRETS-IN-DASH-LOG (٣١ ديسمبر ٢٠٢٦): سجل الإجراءات بياخد الصف كامل (before: r) في مسارات
    // الحذف (actionlog.js:246 · db.js:1515)، والخط الزمني في الداش بيعرض before_json/after_json خام.
    // فحذف مستخدم/مفتاح/سر كان بيحط salt/hash/token في السجل — والسجل بيتقرا بصلاحيات أوسع من الجدول.
    // الحل: تنقية على مستوى الكتابة، في مكان واحد، لكل الحقول اللي اسمها بيقول إنها سر.
    const _SECRET_RE = /^[a-z_]*(hash|salt|token|secret|password|passwd|pass|api_?key|apikey|pin|cvv|otp|refresh|recovery_code|private_key)[a-z_]*$/i;
    function _redactValue(v, depth) {
      if (depth > 4 || v == null) return v;
      if (Array.isArray(v)) return v.map((x) => _redactValue(x, depth + 1));
      if (typeof v !== 'object') return v;
      const out = {};
      for (const k of Object.keys(v)) out[k] = _SECRET_RE.test(k) ? '[REDACTED]' : _redactValue(v[k], depth + 1);
      return out;
    }
    function _redactJson(str) {
      if (!str) return str;
      try { return JSON.stringify(_redactValue(JSON.parse(str), 0)); }
      catch (e) { return String(str).replace(/("(?:[a-z_]*)(?:hash|salt|token|secret|password|api_?key|pin|cvv|otp)[a-z_]*"\s*:\s*)"[^"]*"/gi, '$1"[REDACTED]"'); }
    }
    let _bj = packJson(o.before), _aj = packJson(o.after);
    _bj = _redactJson(_bj); _aj = _redactJson(_aj);
    if (!_aj && _act !== 'delete' && o.entity && o.entity_id != null) { const _r = snapEntity(o.entity, o.entity_id); if (_r) _aj = packJson(_r); }
    if (!_bj && (_act === 'update' || _act === 'op_cancel' || /edit|reopen|change/i.test(_act))) _bj = JSON.stringify({ _missing: true, _note: 'no pre-image supplied by caller' });
    if (!_aj && _act === 'delete') _aj = JSON.stringify({ _deleted: true });
    D.db.prepare(`INSERT INTO action_log
      (at,user_id,username,role,ip,surface,action,entity,entity_id,item_code,output_ref,before_json,after_json,detail,request_id,ok,err)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      at,
      o.user_id != null ? o.user_id : (st.uid != null ? st.uid : null),
      clean(o.username || st.user || '', 80) || 'system:script',   // 2026-12-14 (main): الفارغ غير مقبول في سجل تدقيق
      clean(o.role || st.role || '', 40) || 'system',
      clean(o.ip || st.ip || '', 60) || '-',
      clean(o.surface || st.surface || 'system', 40) || 'system',
      clean(o.action || 'unknown', 40),
      clean(o.entity || '', 60) || null,
      clean(o.entity_id || '', 80) || null,
      clean(o.item_code || '', 40) || null,
      clean(o.output_ref || '', 200) || null,
      _bj,
      _aj,
      (clean(o.detail || '', 500) + _geoTag).trim().slice(0, 500).replace(/(Bearer\s+)[A-Za-z0-9._-]{8,}/g, '$1[REDACTED]') || null,
      _rid,
      o.ok === 0 ? 0 : 1,
      clean(o.err || '', 300) || null,
    );
    return true;
  } catch (e) {
    console.error('action_log:', e && e.message);
    // 2026-12-23 (قرار main): سجل الإجراءات ما يتبلعش في صمت.
    // العمليات التدميرية بتنادي mustLog ⇒ تفشل. العمليات الروتينية (فلوس/تحصيل) بتكمل،
    // بس السطر بيتكتب في ملف fallback + عدّاد بيظهر في /api/health — مش هنوقف تحصيل عشان اللوج وقع.
    try { _fallbackWrite(o, e); } catch (e2) { }
    return false;
  }
}

// ملف الطوارئ: كل سطر JSON كامل عشان يترحّل لـaction_log بعدين من غير فقد
function _fallbackWrite(o, err) {
  const fs = require('node:fs'), path = require('node:path');
  const dir = D.DATA_DIR || path.join(__dirname, 'data');
  const f = path.join(dir, 'audit-fallback.log');
  const line = JSON.stringify({ at: nowIso(), err: String((err && err.message) || err).slice(0, 200), row: o || {} });
  fs.appendFileSync(f, line + '\n', { mode: 0o600 });
  _fallbackN++;
}
let _fallbackN = 0;
function fallbackCount() {
  const fs = require('node:fs'), path = require('node:path');
  const f = path.join(D.DATA_DIR || path.join(__dirname, 'data'), 'audit-fallback.log');
  let lines = 0, bytes = 0, oldest_at = null, oldest_age_h = 0;
  try {
    const st = fs.statSync(f); bytes = st.size;
    const rows = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
    lines = rows.length;
    // 2026-12-23 (أمر main): تراكم صامت = نفس عيب البلع. عمر أقدم سطر لازم يبان.
    try { const first = JSON.parse(rows[0]); oldest_at = first && first.at ? String(first.at) : null; } catch (e) { oldest_at = null; }
    if (!oldest_at) { try { oldest_at = st.mtime.toISOString(); } catch (e) { } }
    if (oldest_at) oldest_age_h = Math.max(0, Math.round((Date.now() - new Date(oldest_at).getTime()) / 3600000));
  } catch (e) { }
  return { lines: lines, bytes: bytes, in_process: _fallbackN, oldest_at: oldest_at, oldest_age_h: oldest_age_h, file: f };
}
// فحص قبل العملية التدميرية: لو السجل مش بيكتب خالص، الحذف ما يبدأش
function healthcheck() {
  if (log({ action: 'audit_probe', entity: 'system', entity_id: 'probe' }) !== false) return true;
  const e = new Error('سجل الإجراءات ما بيكتبش — العملية التدميرية اتوقفت قبل ما تبدأ (حذف بلا أثر ممنوع).');
  e.status = 500;
  throw e;
}

// للعمليات التدميرية: حذف بلا أثر أسوأ من حذف ما حصلش
function mustLog(o) {
  if (log(o) !== false) return true;
  const e = new Error('سجل الإجراءات ما اتكتبش — العملية التدميرية اتوقفت (حذف بلا أثر ممنوع).');
  e.status = 500;
  throw e;
}



// 2026-12-14 (main): مجلد النسخ الاحتياطية محمي — أي تنضيف جماعي ممنوع يلمسه، والملفات تتمسح بقرار صريح بس.
const PROTECTED_DIRS = ['private-backups-diziel'];
function protectedRoot() { try { return path.resolve(path.dirname(D.DATA_DIR)); } catch (e) { return ''; } }
function isProtectedPath(p) {
  const base = protectedRoot(); if (!base || !p) return false;
  const abs = path.resolve(String(p));
  return PROTECTED_DIRS.some((d) => { const root = path.join(base, d); return abs === root || abs.startsWith(root + path.sep); });
}

// 2026-12-14 (main): أي مسح صفوف لازم يمر من هنا — صف delete لكل صف + request_id واحد يربط المجموعة.
// ممنوع DELETE مباشر في سكريبت تشغيل: سكريبتات /tmp هي التي كسرت السجل من قبل.
function newRequestId() { return 'purge-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'); }
// 2026-12-15 (فحص أمان): لقطة الحذف تغطي كل جدول — الصف بيتصوّر قبل الحذف ويبقى قابل للاسترجاع.
// deleted_rows(at, tbl, code, row_json, src) كانت ١٠ جداول بس؛ بقت من هنا مصدر واحد لكل مسارات الحذف.
const SNAP_DDL = [
  `CREATE TABLE IF NOT EXISTS deleted_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, tbl TEXT, code TEXT, row_json TEXT, src TEXT)`,
  'CREATE INDEX IF NOT EXISTS dr_tbl ON deleted_rows(tbl, at)',
  'CREATE INDEX IF NOT EXISTS dr_code ON deleted_rows(tbl, code)',
];
let _snapReady = false;
function snapEnsure() {
  if (_snapReady) return;
  try { for (const q of SNAP_DDL) D.db.exec(q); _snapReady = true; } catch (e) { /* مفيش كسر للفعل لو اللقطة فشلت */ }
}
// 2026-12-15 (فحص أمان — جولة 3): عمود المفتاح الحقيقي للجدول
const _pkCache2 = new Map();
function _pkOf2(t) {
  const k = String(t || '').replace(/"/g, '');
  if (_pkCache2.has(k)) return _pkCache2.get(k);
  let pk = null;
  try { const cols = D.db.prepare('PRAGMA table_info("' + k + '")').all(); const p = cols.filter(function (c) { return Number(c.pk) > 0; }).sort(function (a, b) { return Number(a.pk) - Number(b.pk); })[0]; if (p) pk = p.name; } catch (e) { }
  _pkCache2.set(k, pk); return pk;
}
function _rowKey(tbl, row) {
  if (!row) return '';
  const pk = _pkOf2(tbl);
  if (pk && row[pk] != null) return String(row[pk]);
  if (row.code != null) return String(row.code);
  if (row.id != null) return String(row.id);
  if (row.rowid != null) return String(row.rowid);
  return '';
}
function snapDeleted(tbl, row, src) {
  try {
    if (!tbl || !row) return null;
    snapEnsure();
    const code = _rowKey(tbl, row);   // 2026-12-15 (فحص أمان): المفتاح من PRAGMA لا افتراض code/id (sessions.token، dept.key)
    const r = D.db.prepare('INSERT INTO deleted_rows (at,tbl,code,row_json,src) VALUES (?,?,?,?,?)')
      .run(nowIso(), String(tbl), code, JSON.stringify(row), String(src || 'app').slice(0, 40));
    return Number(r.lastInsertRowid);
  } catch (e) { return null; }
}
// استرجاع صف محذوف: يرجع نفس الأعمدة التي كانت في الصف (المفاتيح التي يعرفها الجدول فقط)
function restoreDeleted(id, user, ip) {
  snapEnsure();
  const r = D.db.prepare('SELECT * FROM deleted_rows WHERE id=?').get(Number(id) || 0);
  if (!r) throw Object.assign(new Error('اللقطة غير موجودة'), { status: 404 });
  let row = {}; try { row = JSON.parse(r.row_json || '{}'); } catch (e) { throw Object.assign(new Error('اللقطة تالفة'), { status: 400 }); }
  const tbl = String(r.tbl || '');
  const cols = new Set(D.db.prepare('PRAGMA table_info("' + tbl.replace(/"/g, '') + '")').all().map(c => c.name));
  if (!cols.size) throw Object.assign(new Error('الجدول غير موجود: ' + tbl), { status: 400 });
  const keys = Object.keys(row).filter(k => cols.has(k));
  if (!keys.length) throw Object.assign(new Error('لا توجد أعمدة قابلة للاسترجاع'), { status: 400 });
  // 2026-12-19 (مراجعة أمنية — بند ٢٠): استرجاع صف محذوف كان بيعيد جلسات مقفولة للحياة،
  //   و INSERT OR REPLACE بيكتب الصف القديم فوق الصف الحالي. الجلسات مستثناة، والاسترجاع ما يمسحش صف موجود.
  if (/^(sessions|auth_tokens)$/i.test(tbl)) throw Object.assign(new Error('صفوف الجلسات/التوكنات ما تترجعش من اللقطات — الدخول يتعمل من جديد'), { status: 400 });
  const sql = 'INSERT OR IGNORE INTO "' + tbl + '" (' + keys.map(k => '"' + k + '"').join(',') + ') VALUES (' + keys.map(() => '?').join(',') + ')';
  const _ins = D.db.prepare(sql).run(...keys.map(k => row[k]));
  if (!_ins.changes) throw Object.assign(new Error('الصف موجود بالفعل — الاسترجاع مش بيكتب فوق الصف الحالي'), { status: 409 });
  D.bump();
  log({ action: 'restore', entity: tbl, entity_id: r.code || '', before: { deleted_row_id: r.id, at: r.at }, after: { restored: keys.length + ' عمود' }, detail: 'استرجاع صف محذوف من اللقطة', username: (user && (user.username || user)) || 'system:script', role: (user && user.role) || 'system', surface: 'script', ip: ip || '-', request_id: 'rst-' + r.id });
  return { ok: true, tbl, code: r.code, restored_columns: keys.length };
}
function purgeRows(table, rows, opts) {
  opts = opts || {};
  const rid = opts.requestId || newRequestId();
  const list = (rows || []).filter(Boolean);
  const _pk = _pkOf2(table);
  const key = _pk || (list.length && ('code' in list[0]) ? 'code' : 'id');   // 2026-12-15 (فحص أمان): المفتاح من PRAGMA (sessions.token, dept.key)
  const base = { username: opts.by || 'system:script', role: opts.role || 'system', surface: opts.surface || 'script', ip: opts.ip || '-', request_id: rid };
  let done = 0;
  for (const r of list) {
    const id = String(r[key]);
    snapDeleted(table, r, 'purge');
    log(Object.assign({}, base, { action: 'delete', entity: table, entity_id: id, before: r, detail: String(opts.why || '').slice(0, 200) }));
    try { D.db.prepare(`DELETE FROM "${table}" WHERE "${key}"=?`).run(r[key]); done++; }
    catch (e) { log(Object.assign({}, base, { action: 'delete', entity: table, entity_id: id, before: r, ok: 0, err: String((e && e.message) || e).slice(0, 300), detail: 'delete failed' })); }
  }
  return { request_id: rid, requested: list.length, deleted: done };
}
function purgeFile(file, why, opts) {
  opts = opts || {};
  const rid = opts.requestId || newRequestId();
  if (isProtectedPath(file) && !opts.explicit) {
    log({ action: 'file_delete', entity: 'files', entity_id: path.basename(String(file)), detail: JSON.stringify({ path: file, refused: true, why: String(why || '') }).slice(0, 400), username: opts.by || 'system:script', role: opts.role || 'system', surface: 'script', ip: opts.ip || '-', request_id: rid, ok: 0, err: 'protected path — needs explicit decision' });
    return { request_id: rid, deleted: false, refused: true, reason: 'protected path' };
  }
  let bytes = 0; try { bytes = fs.statSync(file).size; } catch (e) { bytes = 0; }
  const rec = { path: file, bytes, why: String(why || '') };
  log({ action: 'file_delete', entity: 'files', entity_id: path.basename(file), detail: JSON.stringify(rec).slice(0, 400), before: rec, username: opts.by || 'system:script', role: opts.role || 'system', surface: 'script', ip: opts.ip || '-', request_id: rid, ok: 1 });
  try { fs.unlinkSync(file); return { request_id: rid, deleted: true, bytes }; }
  catch (e) { log({ action: 'file_delete', entity: 'files', entity_id: path.basename(file), detail: JSON.stringify(rec).slice(0, 400), username: opts.by || 'system:script', role: 'system', surface: 'script', ip: '-', request_id: rid, ok: 0, err: String((e && e.message) || e).slice(0, 300) }); return { request_id: rid, deleted: false, bytes, err: String((e && e.message) || e) }; }
}


function purgeFileSafe(file, why, opts) {   // نفس purgeFile بس مبتعملش throw — بديل مباشر لـ fs.unlinkSync في مسارات التنضيف
  try { return purgeFile(file, why, opts); } catch (e) { return { deleted: false, err: String((e && e.message) || e) }; }
}

const TIMELINE_SQL = `SELECT * FROM (
  SELECT 'action_log' AS source, al.at, al.username, al.role, al.ip, al.surface, al.action, al.entity, al.entity_id, al.item_code, al.detail, al.ok
    FROM action_log al
  UNION ALL
  SELECT 'audit', a.at, a."user", NULL, a.ip, COALESCE(NULLIF(a.entity,''),'api'), a.action, a.entity, a.code, NULL, a.detail, 1
    FROM audit a
  UNION ALL
  SELECT 'dash_events', e.at, e.actor, NULL, NULL, 'dashboard', e.kind, 'dash_items', e.item_code, e.item_code,
         COALESCE(e.note, NULLIF(TRIM(COALESCE(e.field,'') || ' ' || COALESCE(e.from_value,'') || ' → ' || COALESCE(e.to_value,'')), '')), 1
    FROM dash_events e
) WHERE 1=1`;

function timeline(qs) {
  const w = [], a = [];
  const item = clean(qs.get('item'), 40); if (item) { w.push('item_code=?'); a.push(item); }
  const surface = clean(qs.get('surface'), 40); if (surface) { w.push('surface=?'); a.push(surface); }
  const action = clean(qs.get('action'), 40); if (action) { w.push('action=?'); a.push(action); }
  const user = clean(qs.get('user'), 80); if (user) { w.push('username=?'); a.push(user); }
  const src = clean(qs.get('source'), 20); if (src) { w.push('source=?'); a.push(src); }
  const from = clean(qs.get('from'), 20); if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { w.push('at>=?'); a.push(from + 'T00:00:00Z'); }
  const to = clean(qs.get('to'), 20); if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { w.push('at<=?'); a.push(to + 'T23:59:59Z'); }
  const limit = Math.min(1000, Math.max(1, parseInt(qs.get('limit') || '200', 10) || 200));
  const where = w.length ? ' AND ' + w.join(' AND ') : '';
  const rows = D.db.prepare(TIMELINE_SQL + where + ' ORDER BY at DESC LIMIT ?').all(...a, limit);
  const counts = { action_log: 0, audit: 0, dash_events: 0 };
  try { rows.forEach((r) => { counts[r.source] = (counts[r.source] || 0) + 1; }); } catch { }
  return { rows, counts, limit, filters: { item, surface, action, user, source: src, from, to } };
}

function arNum(n) { return String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]); }
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const SURFACES = ['dashboard', 'bol', 'quotes', 'finance', 'hr', 'admin', 'track', 'documents', 'agents', 'archive', 'auth', 'export', 'api', 'system'];
const ACTIONS = ['create', 'update', 'delete', 'approve', 'login', 'logout', 'export', 'print', 'override', 'read'];

function screenHtml(qs, u) {
  const { rows, counts } = timeline(qs);
  const f = (k, v) => (clean(qs.get(k), 80) === v ? ' selected' : '');
  const inp = (k, ph) => '<input name="' + k + '" value="' + esc(clean(qs.get(k), 80)) + '" placeholder="' + ph + '">';
  const sel = (k, list) => '<select name="' + k + '"><option value="">الكل</option>' + list.map((x) => '<option' + f(k, x) + '>' + esc(x) + '</option>').join('') + '</select>';
  const body = rows.map((r) => '<tr><td class="t">' + esc(String(r.at || '').replace('T', ' ').slice(0, 19)) + '</td>' +
    '<td><span class="src ' + esc(r.source) + '">' + esc({ action_log: 'سجل الإجراءات', audit: 'audit', dash_events: 'سجل البنود' }[r.source] || r.source) + '</span></td>' +
    '<td>' + esc(r.username || '—') + '</td><td>' + esc(r.surface || '—') + '</td><td class="a">' + esc(r.action || '—') + '</td>' +
    '<td class="c">' + esc(r.item_code || r.entity_id || '—') + '</td><td class="t">' + esc(String(r.detail || '').slice(0, 220)) + '</td></tr>').join('');
  return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>سجل الإجراءات</title><style>' +
    'body{font-family:system-ui,Tahoma,sans-serif;background:#f6f8fb;color:#12232e;margin:0;padding:12px}' +
    'h1{font-size:17px;margin:0 0 4px}.sub{font-size:12px;color:#475569;margin-bottom:10px}' +
    'form{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}input,select,button{font:inherit;font-size:12px;padding:5px 7px;border:1px solid #cbd5e1;border-radius:7px;background:#fff}' +
    'button{background:#0b2240;color:#fff;border-color:#0b2240;cursor:pointer}' +
    'table{width:100%;border-collapse:collapse;background:#fff;font-size:12px;table-layout:fixed}' +
    'th{background:#eef2f7;text-align:right;padding:6px;border:1px solid #cbd5e1;font-size:11.5px}' +
    'td{border:1px solid #dbe4ee;padding:5px;vertical-align:top;overflow-wrap:anywhere;word-break:break-word}td.t{line-height:1.6;word-break:break-all}td.c{font-family:monospace;font-size:11px;color:#0f766e}td.a{font-family:monospace;font-size:11px}' +
    '.src{border-radius:5px;padding:0 6px;font-size:10.5px;color:#fff;white-space:nowrap}.src.action_log{background:#0b2240}.src.audit{background:#0f766e}.src.dash_events{background:#7c3aed}' +
    '.k{display:inline-block;background:#fff;border:1px solid #cbd5e1;border-radius:7px;padding:3px 8px;font-size:11.5px;margin-left:6px}' +
    '</style></head><body><h1>سجل الإجراءات</h1>' +
    '<div class="sub">خط زمني واحد لكل ما حصل في النظام: <b>action_log</b> (سجل الإجراءات الجديد) + <b>audit</b> + <b>سجل البنود</b>. ' +
    'السجل الجديد <b>append-only</b>: لا تعديل ولا حذف على أي صف.</div>' +
    '<div class="sub">' + ['action_log', 'audit', 'dash_events'].map((k) => '<span class="k">' + esc({ action_log: 'سجل الإجراءات', audit: 'audit', dash_events: 'سجل البنود' }[k]) + ': <b>' + arNum(counts[k] || 0) + '</b></span>').join('') + '</div>' +
    '<form method="get">' + inp('item', 'كود البند') + sel('surface', SURFACES) + sel('action', ACTIONS) + inp('user', 'المستخدم') + sel('source', ['action_log', 'audit', 'dash_events']) +
    inp('from', 'من YYYY-MM-DD') + inp('to', 'إلى YYYY-MM-DD') + '<button>اعرض</button></form>' +
    '<table><thead><tr><th style="width:130px">الوقت</th><th style="width:95px">المصدر</th><th style="width:110px">المستخدم</th><th style="width:85px">الشاشة</th><th style="width:85px">الإجراء</th><th style="width:95px">البند</th><th>التفصيل</th></tr></thead><tbody>' +
    (body || '<tr><td colspan="7">لا صفوف مطابقة للفلتر</td></tr>') + '</tbody></table>' +
    '<div class="sub" style="margin-top:8px">آخر ' + arNum(rows.length) + ' صف · المستخدم الحالي: ' + esc((u && (u.username || u.name)) || '—') + '</div></body></html>';
}

async function route(ctx) {
  const { p, method, res, url, u, send, HttpErr: H } = ctx;
  if (p[0] !== 'dashboard' || p[1] !== 'actions') return false;
  if (!u) throw new H(401, 'محتاج تسجيل دخول');
  if (method !== 'GET') throw new H(405, 'هذا المسار للقراءة فقط');
  if (p[2] === 'json') { send(res, 200, timeline(url.searchParams)); return true; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(screenHtml(url.searchParams, u));
  return true;
}

module.exports = { fallbackWrite: _fallbackWrite, snapDeleted, snapEnsure, restoreDeleted, log, mustLog, healthcheck, fallbackCount, timeline, route, screenHtml, ensure, SURFACES, ACTIONS, purgeRows, purgeFile, purgeFileSafe, newRequestId, isProtectedPath };
