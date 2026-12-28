'use strict';
// المستندات التعاقدية: كود + إصدار + نص + حالة مراجعة محامٍ + دفعات مراجعة + بوابة إصدار (قرار محمد 2026-12-15).
// الملحق والبوليصة بيمشوا في نفس مسار مراجعة المحامي، ومفيش طباعة ولا إرسال لمزود قبل الاعتماد.
const fs = require('fs');
const path = require('path');
const D = require('./db');
const AL = require('./actionlog');
const LT = require('./legaltpl');   // LEGAL-TPL-SINGLE-SOURCE (٢٨ ديسمبر ٢٠٢٦): نص العقد في legal_tpl بس — هنا الحالة والمراجعة.

const STATUSES = ['draft', 'lawyer_review', 'approved', 'rejected'];
const LABEL = { draft: 'مسودة', lawyer_review: 'تحت مراجعة محامٍ', approved: 'معتمد', rejected: 'مرفوض' };
const KINDS = { bol_terms: 'شروط بوليصة', provider_addendum: 'ملحق مزود', other: 'مستند آخر' };
const READ_ROLES = ['admin', 'executive', 'sales_mgr', 'acc_mgr', 'accountant', 'ops_mgr', 'sales', 'operations', 'data'];
const WRITE_ROLES = ['admin', 'executive', 'sales_mgr', 'acc_mgr', 'ops_mgr', 'sales', 'operations'];
const APPROVE_ROLES = ['admin', 'executive'];
const U = (v) => String(v == null ? '' : v).toUpperCase();
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);
const now = () => new Date().toISOString();
const alog = (o) => { try { AL.log(o); } catch (e) { console.error('ALOG contract_docs:', e && e.message); } };
const bump = () => { try { if (typeof D.bump === 'function') D.bump(); } catch (e) {} };

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS contract_docs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, kind TEXT NOT NULL DEFAULT 'other',
    title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
    reviewer TEXT, reviewed_at TEXT, review_note TEXT, effective_from TEXT,
    created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT,
    is_test INTEGER DEFAULT 0, UNIQUE(code, version))`);
  // ٢٨ ديسمبر ٢٠٢٦: الإصدار القانوني اللي الصف ده بيتكلم عنه. NULL = صف قديم مش مربوط بقالب.
  try { const cols = new Set(D.db.prepare('PRAGMA table_info(contract_docs)').all().map((c) => c.name)); if (!cols.has('tpl_version')) D.db.exec('ALTER TABLE contract_docs ADD COLUMN tpl_version INTEGER'); } catch (e) { console.error('contract_docs.tpl_version:', e && e.message); }
  D.db.exec(`CREATE TABLE IF NOT EXISTS contract_review_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, note TEXT,
    created_by TEXT, created_at TEXT, sent_at TEXT, sent_to TEXT, closed_at TEXT, is_test INTEGER DEFAULT 0)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS contract_review_batch_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL,
    doc_code TEXT NOT NULL, doc_version INTEGER NOT NULL,
    snapshot_body TEXT NOT NULL, status_at_snapshot TEXT)`);
  ready = true;
}
ensure();

// النص بييجي من legal_tpl (الإصدار المربوط بالصف)؛ لو الصف قديم ومش مربوط، بنرجع للنص المحفوظ معاه (تاريخ).
const tplBody = (row) => {
  const v = row && row.tpl_version != null ? LT.bodyAt(row.code, row.tpl_version) : null;
  return v == null ? String((row && row.body) || '') : v;
};
const withBody = (row) => (row ? Object.assign({}, row, { body: tplBody(row) }) : null);
const allOf = (code) => D.db.prepare('SELECT * FROM contract_docs WHERE UPPER(code)=? ORDER BY version DESC').all(U(code)).map(withBody);
const latest = (code) => allOf(code)[0] || null;
const atVer = (code, version) => withBody(D.db.prepare('SELECT * FROM contract_docs WHERE UPPER(code)=? AND version=?').get(U(code), Number(version) || 0) || null);

// بوابة الإصدار: معتمد + الإصدار نفسه + تاريخ السريان جاء. أي شيء غير ذلك = لا طباعة ولا إرسال لمزود.
function canIssue(code, version) {
  const d = version ? atVer(code, version) : latest(code);
  if (!d) return { ok: false, why: 'المستند غير موجود' };
  if (d.status !== 'approved') return { ok: false, why: 'المستند ' + (LABEL[d.status] || d.status) + ' — لا إصدار ولا إرسال لمزوّد قبل الاعتماد' };
  // ٢٨ ديسمبر ٢٠٢٦: الاعتماد مربوط بإصدار نص بعينه. لو القالب اتعدّل بعده، الاعتماد مابيسريش على النص الجديد.
  const curTpl = LT.currentVersion(d.code);
  if (d.tpl_version == null) return { ok: false, why: 'الاعتماد مش مربوط بإصدار قالب — اعتمد الإصدار الحالي من شاشة القوالب' };
  if (Number(d.tpl_version) !== Number(curTpl)) return { ok: false, why: 'نص المستند اتغير بعد الاعتماد (معتمد v' + d.tpl_version + ' · الحالي v' + curTpl + ') — محتاج اعتماد جديد' };
  const today = now().slice(0, 10);
  if (d.effective_from && String(d.effective_from).slice(0, 10) > today) return { ok: false, why: 'تاريخ السريان لم يحن بعد (' + String(d.effective_from).slice(0, 10) + ')' };
  return { ok: true, doc: d };
}

const CAN = {
  draft: ['lawyer_review'],
  lawyer_review: ['approved', 'rejected', 'draft'],
  rejected: ['draft', 'lawyer_review'],
  approved: [],
};

function setStatus(code, version, status, u, note, effectiveFrom) {
  const d = version ? atVer(code, version) : latest(code);
  if (!d) throw new Error('المستند غير موجود');
  if (STATUSES.indexOf(status) === -1) throw new Error('حالة غير معروفة: ' + status);
  if (d.status === 'approved') throw new Error('الإصدار المعتمد مايتعدلش — اعمل إصدار جديد');
  if ((CAN[d.status] || []).indexOf(status) === -1) throw new Error('غير مسموح: ' + LABEL[d.status] + ' ← ' + LABEL[status]);
  if (status === 'approved') {
    if (APPROVE_ROLES.indexOf(u.role) === -1) { const IE = require('./itperms'); if (!IE.isOwner(u)) throw new Error('الاعتماد للإدارة العليا بس'); }
    if (!clip(note, 300)) throw new Error('الاعتماد محتاج مرجع المراجعة (اسم المحامي أو رقم رأيه)');
  }
  const t = now();
  D.db.prepare('UPDATE contract_docs SET status=?, reviewer=?, reviewed_at=?, review_note=?, effective_from=?, updated_by=?, updated_at=? WHERE id=?')
    .run(status, status === 'approved' || status === 'rejected' ? u.username : d.reviewer, (status === 'approved' || status === 'rejected') ? t : d.reviewed_at, clip(note, 300) || d.review_note, clip(effectiveFrom, 10) || d.effective_from, u.username, t, d.id);
  alog({ action: 'contract_doc_status', entity: 'contract_docs', entity_id: d.code + '-v' + d.version, before: { status: d.status }, after: { status: status }, detail: clip(note, 300) || null, username: u.username, role: u.role, surface: 'dashboard' });
  bump();
  return atVer(d.code, d.version);
}

function newVersion(code, u, body, title) {
  const cur = latest(code);
  if (!cur) throw new Error('المستند غير موجود');
  const v = Number(cur.version) + 1;
  const t = now();
  // النص بيتحفظ في legal_tpl (مصدر واحد) والصف هنا بيحمل الحالة والإصدار بس.
  const saved = LT.saveVersion(cur.code, body == null ? cur.body : body, u, 'إصدار من شاشة المستندات التعاقدية' + (title ? ': ' + clip(title, 120) : ''));
  D.db.prepare('INSERT INTO contract_docs(code,version,kind,title,body,status,created_by,created_at,updated_by,updated_at,tpl_version) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(cur.code, v, cur.kind, clip(title, 200) || cur.title, '', 'draft', u.username, t, u.username, t, saved.version);
  alog({ action: 'contract_doc_version', entity: 'contract_docs', entity_id: cur.code + '-v' + v, after: { from: cur.version, to: v }, username: u.username, role: u.role, surface: 'dashboard' });
  bump();
  return atVer(cur.code, v);
}

function nextBatchCode() {
  const y = new Date().getFullYear(); const pre = 'REV-' + y + '-';
  const r = D.db.prepare('SELECT code FROM contract_review_batches WHERE code LIKE ? ORDER BY code DESC LIMIT 1').get(pre + '%');
  const n = r ? parseInt(String(r.code).slice(pre.length), 10) : 0;
  return pre + String(n + 1).padStart(4, '0');
}

function buildBatch(u, note, codes) {
  const want = Array.isArray(codes) && codes.length ? codes.map(U) : null;
  const pool = D.db.prepare('SELECT * FROM contract_docs ORDER BY code ASC, version DESC').all();
  const picked = [];
  const seen = new Set();
  for (const d of pool) {
    if (seen.has(d.code)) continue;
    seen.add(d.code);
    if (want && want.indexOf(U(d.code)) === -1) continue;
    if (!want && ['draft', 'lawyer_review'].indexOf(d.status) === -1) continue;
    picked.push(d);
  }
  if (!picked.length) throw new Error('لا توجد مستندات تحتاج مراجعة');
  const t = now(); const code = nextBatchCode();
  const id = Number(D.db.prepare('INSERT INTO contract_review_batches(code,note,created_by,created_at) VALUES(?,?,?,?)').run(code, clip(note, 300) || null, u.username, t).lastInsertRowid);
  const ins = D.db.prepare('INSERT INTO contract_review_batch_items(batch_id,doc_code,doc_version,snapshot_body,status_at_snapshot) VALUES(?,?,?,?,?)');
  for (const d of picked) ins.run(id, d.code, d.version, String(d.body), d.status);
  // قرار محمد 2026-12-15: دخول المستند في دفعة مراجعة يحوّله «تحت مراجعة محامٍ» تلقائيًا — لا خطوة يدوية ينساها أحد
  const flip = D.db.prepare("UPDATE contract_docs SET status='lawyer_review', updated_by=?, updated_at=? WHERE id=? AND status='draft'");
  for (const d of picked) if (d.status === 'draft') flip.run(u.username, t, d.id);
  alog({ action: 'contract_review_batch', entity: 'contract_review_batches', entity_id: code, after: { items: picked.map((d) => d.code + '-v' + d.version) }, username: u.username, role: u.role, surface: 'dashboard' });
  bump();
  return batchOf(code);
}

const batchOf = (code) => {
  const b = D.db.prepare('SELECT * FROM contract_review_batches WHERE UPPER(code)=?').get(U(code));
  if (!b) return null;
  b.items = D.db.prepare('SELECT doc_code, doc_version, status_at_snapshot, length(snapshot_body) AS chars FROM contract_review_batch_items WHERE batch_id=? ORDER BY doc_code').all(b.id);
  return b;
};

const batches = () => D.db.prepare('SELECT * FROM contract_review_batches ORDER BY id DESC LIMIT 50').all();

function listRows() {
  const all = D.db.prepare('SELECT * FROM contract_docs ORDER BY code ASC, version DESC').all();
  const seen = new Set(); const out = [];
  for (const d of all) { if (seen.has(d.code)) continue; seen.add(d.code); out.push(d); }
  return out;
}

// بيانات أولية: الملحق وإصداري البوليصة كمسودات، النص من ملفات المستودع.
function seed() {
  const dir = path.join(__dirname, 'docs', 'contracts');
  const SEEDS = [
    { file: 'AGR-P-v1.md', code: 'AGR-P-v1', version: 1, kind: 'provider_addendum', title: 'ملحق مسؤولية المزود عن البضاعة', by: 'elhadidi' },
    { file: 'AGR-C-v4.md', code: 'AGR-C-v4', version: 4, kind: 'bol_terms', title: 'شروط بوليصة العميل — إصدار ٤', by: 'agent-dashboard' },
    { file: 'AGR-S-v3.md', code: 'AGR-S-v3', version: 3, kind: 'bol_terms', title: 'شروط بوليصة الجهة المشغّلة — إصدار ٣', by: 'agent-dashboard' },
  ];
  let n = 0;
  try { LT.seed(); } catch (e) { console.error('legaltpl seed:', e && e.message); }
  for (const s of SEEDS) {
    const tplVer = LT.currentVersion(s.code);
    if (!tplVer) { console.error('SEED MISSING TPL ' + s.code + ' ' + s.file); continue; }
    // صف موجود بالفعل لنفس القالب؟ خلاص.
    const same = D.db.prepare('SELECT * FROM contract_docs WHERE UPPER(code)=? AND tpl_version=?').get(U(s.code), tplVer);
    if (same) continue;
    const any = D.db.prepare('SELECT * FROM contract_docs WHERE UPPER(code)=? ORDER BY version DESC LIMIT 1').get(U(s.code));
    const t = now();
    const nextV = any ? Number(any.version) + 1 : 1;
    // النص مابيتخزنش هنا تاني (مصدر واحد = legal_tpl)؛ الصف للاعتماد والمراجعة بس.
    D.db.prepare('INSERT INTO contract_docs(code,version,kind,title,body,status,created_by,created_at,updated_by,updated_at,tpl_version) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(s.code, nextV, s.kind, s.title, '', 'draft', s.by, t, s.by, t, tplVer);
    n++;
  }
  // صفوف قديمة (من قبل التوحيد) بنربطها بالقالب بس لو نصها هو نص القالب بالظبط — غير كده تفضل NULL (مش قابلة للإصدار).
  try {
    for (const s of SEEDS) {
      const tplVer = LT.currentVersion(s.code); const tpl = LT.bodyAt(s.code, tplVer);
      if (!tpl) continue;
      for (const row of D.db.prepare('SELECT * FROM contract_docs WHERE UPPER(code)=? AND tpl_version IS NULL').all(U(s.code))) {
        if (String(row.body || '').trim() === String(tpl).trim()) D.db.prepare('UPDATE contract_docs SET tpl_version=? WHERE id=?').run(tplVer, row.id);
      }
    }
  } catch (e) { console.error('contract_docs tpl bind:', e && e.message); }
  if (n) { alog({ action: 'contract_doc_seed', entity: 'contract_docs', entity_id: 'seed', after: { inserted: n }, username: 'system', role: 'system', surface: 'dashboard' }); bump(); }
  return n;
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'contract-docs') return false;
  if (!u) throw forbid('سجّل الدخول');
  if (READ_ROLES.indexOf(u.role) === -1) { const IE = require('./itperms'); if (!IE.isOwner(u)) throw forbid('المستندات التعاقدية للإدارة والتشغيل'); }
  const canWrite = WRITE_ROLES.indexOf(u.role) !== -1;
  const canApprove = APPROVE_ROLES.indexOf(u.role) !== -1 || (() => { try { return require('./itperms').isOwner(u); } catch (e) { return false; } })();

  if (p[1] === 'batches') {
    if (method === 'GET' && !p[2]) return send(res, 200, { rows: batches() }), true;
    if (method === 'GET' && p[2] && !p[3]) { const b = batchOf(decodeURIComponent(p[2])); if (!b) throw nf('الدفعة غير موجودة'); return send(res, 200, b), true; }
    if (method === 'GET' && p[2] && p[3] === 'text') {
      const b = batchOf(decodeURIComponent(p[2])); if (!b) throw nf('الدفعة غير موجودة');
      const items = D.db.prepare('SELECT doc_code, doc_version, snapshot_body FROM contract_review_batch_items WHERE batch_id=? ORDER BY doc_code').all(b.id);
      const head = '# دفعة مراجعة ' + b.code + '\n\nمسودة — تحتاج مراجعة محامٍ\n\n' + (b.note ? 'ملاحظة: ' + b.note + '\n\n' : '');
      const text = head + items.map((x) => '\n\n---\n\n# ' + x.doc_code + ' (إصدار ' + x.doc_version + ')\n\n' + x.snapshot_body).join('');
      return send(res, 200, { code: b.code, chars: text.length, text: text }), true;
    }
    if (method === 'POST' && !p[2]) {
      if (!canWrite) throw forbid('بناء دفعة مراجعة للإدارة والتشغيل');
      const b = await readBody(req);
      return send(res, 200, buildBatch(u, b.note, b.codes)), true;
    }
    if (method === 'POST' && p[2] && p[3] === 'sent') {
      if (!canWrite) throw forbid('تسجيل الإرسال للإدارة والتشغيل');
      const b = await readBody(req);
      const to = clip(b.to, 200); if (!to) throw bad('اكتب مين استلم الدفعة');
      const cur = batchOf(decodeURIComponent(p[2])); if (!cur) throw nf('الدفعة غير موجودة');
      D.db.prepare('UPDATE contract_review_batches SET sent_at=?, sent_to=? WHERE id=?').run(now(), to, cur.id);
      alog({ action: 'contract_review_batch_sent', entity: 'contract_review_batches', entity_id: cur.code, after: { to: to }, username: u.username, role: u.role, surface: 'dashboard' });
      return send(res, 200, batchOf(cur.code)), true;
    }
    throw nf();
  }

  if (method === 'GET' && !p[1]) {
    const rows = listRows().map((d) => ({ code: d.code, version: d.version, kind: d.kind, kind_label: KINDS[d.kind] || d.kind, title: d.title, status: d.status, status_label: LABEL[d.status] || d.status, reviewer: d.reviewer, reviewed_at: d.reviewed_at, effective_from: d.effective_from, created_by: d.created_by, created_at: d.created_at, chars: String(d.body || '').length }));
    const counts = { draft: 0, lawyer_review: 0, approved: 0, rejected: 0, all: rows.length };
    for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
    return send(res, 200, { rows: rows, counts: counts, statuses: STATUSES.map((s) => ({ code: s, label: LABEL[s] })), kinds: Object.keys(KINDS).map((k) => ({ code: k, label: KINDS[k] })), can_write: canWrite, can_approve: canApprove, batches: batches().slice(0, 10) }), true;
  }

  const code = p[1] ? decodeURIComponent(p[1]) : null;
  if (!code) throw nf();

  if (method === 'GET' && !p[2]) {
    const d = latest(code); if (!d) throw nf('المستند غير موجود');
    const versions = allOf(code).map((x) => ({ version: x.version, status: x.status, status_label: LABEL[x.status] || x.status, created_at: x.created_at, created_by: x.created_by }));
    const gate = canIssue(code);
    return send(res, 200, { doc: d, versions: versions, gate: { ok: gate.ok, why: gate.why || null }, can_write: canWrite, can_approve: canApprove }), true;
  }
  // 2026-12-18 (قرار محمد عبر main): AGR-C-v4 و AGR-S-v3 مسودات — مفيش ورقة تطلع منهم لحد ما يتعدّلوا ويعتمدوا.
  const PRINT_BLOCKED = ['AGR-C-V4', 'AGR-S-V3', 'AGR-P-V1'];   // PENDING-MSG-ID (٢٢ ديسمبر): AGR-P-v1 كان الوحيد اللي مش مقفول — بيتطبع بنص «وكيل بالعمولة» أول ما حالته تبقى approved
  if (method === 'GET' && p[2] === 'print' && PRINT_BLOCKED.includes(String(code || '').toUpperCase())) {
    try { require('./db').audit(u && u.username, 'contract_print_blocked', 'contracts', String(code), null); } catch (e) { process.stderr.write('contract_print_blocked audit failed: ' + ((e && e.message) || e) + '\n'); }
    throw new HttpErrLike(403, 'المستند ده مسودة — الطباعة مقفولة لحد ما يتعدّل ويعتمد.');
  }
  if (method === 'GET' && p[2] === 'print') {
    const g = canIssue(code, null);
    if (!g.ok) throw new HttpErrLike(409, g.why);
    return send(res, 200, { code: g.doc.code, version: g.doc.version, title: g.doc.title, body: g.doc.body }), true;
  }
  if (method === 'POST' && p[2] === 'status') {
    if (!canWrite) throw forbid('تغيير حالة المستند للإدارة والتشغيل');
    const b = await readBody(req);
    const ver = b.version ? Number(b.version) : (latest(code) || {}).version;
    return send(res, 200, setStatus(code, ver, String(b.status || ''), u, b.note, b.effective_from)), true;
  }
  if (method === 'POST' && p[2] === 'version') {
    if (!canWrite) throw forbid('إصدار نسخة جديدة للإدارة والتشغيل');
    const b = await readBody(req);
    return send(res, 200, newVersion(code, u, b.body, b.title)), true;
  }
  throw nf();
}

class HttpErrLike extends Error { constructor(code, msg) { super(msg); this.status = code; this.statusCode = code; } }

// بيانات أولية عند أول تحميل (idempotent) — بعد تعريف كل الدوال
try { seed(); } catch (e) { console.error("contractdocs seed:", e && e.message); }

module.exports = { route, ensure, seed, canIssue, setStatus, newVersion, buildBatch, batchOf, latest, atVer, tplBody, STATUSES, LABEL, KINDS };
