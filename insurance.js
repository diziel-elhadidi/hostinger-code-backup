'use strict';
// ============================================================================
// insurance.js — مطالبة التأمين كملف (قرار محمد ١٩ ديسمبر ٢٠٢٦، عبر main)
// رقم مطالبة · شركة · قيمة · حالة (مفتوحة · تحت المعاينة · مقبولة · مرفوضة · مصروفة) · مهلة · مستندات مطلوبة.
// ============================================================================
const D = require('./db');
const AL = require('./actionlog');

const STATUS = ['مفتوحة', 'تحت المعاينة', 'مقبولة', 'مرفوضة', 'مصروفة'];
const OPEN = ['مفتوحة', 'تحت المعاينة'];
let ready = false;
function ensure() {
  if (ready) return;
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS ins_claims (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, op_code TEXT, claim_no TEXT, company TEXT, amount REAL, cur TEXT, status TEXT, deadline TEXT, docs_required TEXT, docs TEXT, note TEXT, opened_at TEXT, opened_by TEXT, closed_at TEXT, closed_by TEXT, history TEXT)");
    D.db.exec('CREATE INDEX IF NOT EXISTS ins_claims_op ON ins_claims(op_code)');
    D.db.exec('CREATE INDEX IF NOT EXISTS ins_claims_status ON ins_claims(status)');
    // 2026-12-22: collect_log مكانت موجودة في أي مكان (لا في المخطط ولا في أي موديول) — فالتذكير كان بيرمي
    // "no such table" أول مطالبة تقرب مهلتها. بننشئها هنا + فهرس فريد عشان INSERT OR IGNORE يبقى idempotent فعلًا.
    D.db.exec('CREATE TABLE IF NOT EXISTS collect_log (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT, invoice TEXT, cur TEXT, stage TEXT, due TEXT, days_late INTEGER, at TEXT, by_user TEXT, note TEXT)');
    D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS collect_log_once ON collect_log(party, invoice, stage)');
  } catch (e) {
    console.error('[swallow-fixed] insurance.js:14 — الكتابة فشلت:', e && e.message);
}
  ready = true;
}
const N = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const todayISO = () => { try { return require('./compute').computeAll().today; } catch (e) { return new Date().toISOString().slice(0, 10); } };
const err = (s, m) => { const e = new Error(m); e.status = s; return e; };
const parse = (v, d) => { try { const x = v ? JSON.parse(v) : d; return x == null ? d : x; } catch (e) { return d; } };
const dayDiff = (due, today) => { const a = Date.parse(String(due || '').slice(0, 10) + 'T00:00:00Z'), b = Date.parse(String(today || '').slice(0, 10) + 'T00:00:00Z'); if (!isFinite(a) || !isFinite(b)) return null; return Math.round((b - a) / 86400000); };

// دالة نقية: حالة المهلة — مفتوحة/قربت/فاتت/مقفولة
function deadlineState(deadline, today) {
  if (!deadline) return { state: 'بدون مهلة', days_left: null, days_late: 0 };
  const d = dayDiff(deadline, today || todayISO());
  if (d == null) return { state: 'بدون مهلة', days_left: null, days_late: 0 };
  if (d > 0) return { state: 'فاتت المهلة', days_left: 0, days_late: d };   // d = أيام التأخير عن المهلة
  if (d >= -7) return { state: 'المهلة قربت', days_left: -d, days_late: 0 };
  return { state: 'جوّه المهلة', days_left: -d, days_late: 0 };
}
// دالة نقية: هل ينفع الانتقال بين الحالتين؟
function canMove(from, to) {
  const f = String(from || 'مفتوحة'), t = String(to || '');
  if (STATUS.indexOf(t) < 0) return { ok: false, why: 'حالة غير معروفة: ' + t };
  if (f === t) return { ok: false, why: 'المطالبة على الحالة دي بالفعل' };
  if (f === 'مصروفة') return { ok: false, why: 'المطالبة مصروفة ومقفولة — مفيش تغيير بعد الصرف' };
  if (f === 'مرفوضة' && t !== 'تحت المعاينة' && t !== 'مفتوحة') return { ok: false, why: 'المرفوضة ترجع للمعاينة الأول لو الشركة راجعت القرار' };
  return { ok: true };
}
function view(row) {
  if (!row) return null;
  const today = todayISO();
  return { code: row.code, op: row.op_code, claim_no: row.claim_no, company: row.company, amount: r2(N(row.amount)), cur: row.cur || 'EGP', status: row.status, deadline: row.deadline || null, deadline_state: deadlineState(row.deadline, today), docs_required: parse(row.docs_required, []), docs: parse(row.docs, []), note: row.note || null, opened_at: row.opened_at, opened_by: row.opened_by, closed_at: row.closed_at || null, history: parse(row.history, []) };
}
function list({ op, status, limit } = {}) {
  ensure();
  let sql = 'SELECT * FROM ins_claims WHERE 1=1'; const args = [];
  if (op) { sql += ' AND op_code=?'; args.push(String(op)); }
  if (status) { sql += ' AND status=?'; args.push(String(status)); }
  sql += ' ORDER BY id DESC LIMIT ' + Math.min(500, Math.max(1, Number(limit) || 100));
  return D.db.prepare(sql).all(...args).map(view);
}
function create({ op, claim_no, company, amount, cur, deadline, docs_required, note, user, ip }) {
  ensure();
  const o = String(op || '').trim(); if (o && !D.db.prepare('SELECT 1 FROM operations WHERE code=?').get(o)) throw err(404, 'النقلة غير موجودة');
  const cn = String(claim_no || '').trim(); if (cn.length < 2) throw err(400, 'رقم المطالبة إجباري');
  const co = String(company || '').trim(); if (co.length < 2) throw err(400, 'اسم شركة التأمين إجباري');
  const amt = Number(amount); if (!(amt > 0)) throw err(400, 'قيمة المطالبة يجب أن تكون أكبر من صفر');
  const docs = Array.isArray(docs_required) ? docs_required.map((x) => String(x).trim()).filter(Boolean) : [];
  const code = 'IC-' + Date.now().toString(36).toUpperCase().slice(-6) + '-' + Math.floor(Math.random() * 900 + 100);
  const hist = [{ at: now(), status: 'مفتوحة', by: String((user && user.username) || ''), note: 'فتح المطالبة' }];
  D.db.prepare('INSERT INTO ins_claims(code, op_code, claim_no, company, amount, cur, status, deadline, docs_required, docs, note, opened_at, opened_by, history) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, o || null, cn.slice(0, 60), co.slice(0, 120), r2(amt), String(cur || 'EGP').slice(0, 8), 'مفتوحة', String(deadline || '').trim() || null, JSON.stringify(docs), JSON.stringify([]), String(note || '').trim().slice(0, 500) || null, now(), String((user && user.username) || ''), JSON.stringify(hist));
  try { AL.log({ surface: 'api', role: user && user.role, ip: ip || '-', action: 'ins_claim_open', entity: 'ins_claims', entity_id: code, before: null, after: { op: o, company: co, amount: amt }, detail: 'مطالبة تأمين جديدة', username: user && user.username }); } catch (e) {}
  try { D.audit(user && user.username, 'ins_claim_open', 'ins_claims', code, { op: o, company: co, amount: amt, deadline: deadline || null }); } catch (e) {}
  return view(D.db.prepare('SELECT * FROM ins_claims WHERE code=?').get(code));
}
function update({ code, status, docs, note, amount, deadline, user, ip }) {
  ensure();
  const row = D.db.prepare('SELECT * FROM ins_claims WHERE code=?').get(String(code || '')); if (!row) throw err(404, 'المطالبة غير موجودة');
  const to = status == null ? row.status : String(status);
  if (to !== row.status) { const mv = canMove(row.status, to); if (!mv.ok) throw err(400, mv.why); }
  const hist = parse(row.history, []); if (to !== row.status) hist.push({ at: now(), status: to, by: String((user && user.username) || ''), note: String(note || '').trim().slice(0, 300) || null });
  const dl = Array.isArray(docs) ? JSON.stringify(docs.map((d) => (typeof d === 'string' ? { name: d } : d))) : row.docs;
  const amt = amount == null || String(amount).trim() === '' ? row.amount : r2(Number(amount));
  if (amount != null && !(Number(amount) > 0)) throw err(400, 'قيمة المطالبة يجب أن تكون أكبر من صفر');
  const closed = (to === 'مصروفة' || to === 'مرفوضة') ? (row.closed_at || now()) : null;
  D.db.prepare('UPDATE ins_claims SET status=?, docs=?, note=COALESCE(?,note), amount=?, deadline=COALESCE(?,deadline), closed_at=?, closed_by=?, history=? WHERE code=?')
    .run(to, dl, String(note || '').trim().slice(0, 500) || null, amt, String(deadline || '').trim() || null, closed, closed ? String((user && user.username) || '') : null, JSON.stringify(hist), row.code);
  try { D.audit(user && user.username, 'ins_claim_update', 'ins_claims', row.code, { from: row.status, to: to, amount: amt }); } catch (e) {}
  return view(D.db.prepare('SELECT * FROM ins_claims WHERE code=?').get(row.code));
}
// تذكير بالمهل — بينده startJobs() كل ٦ ساعات من startBackground() في server.js (كان مكتوب هنا إنه بينده من مسح التحصيل اليومي، وده نداء مكانش موجود)
function sweepDeadlines() {
  ensure();
  const rows = D.db.prepare("SELECT * FROM ins_claims WHERE status IN ('مفتوحة','تحت المعاينة')").all();
  let sent = 0; const NT = require('./notify'); const today = todayISO();
  for (const r of rows) {
    const ds = deadlineState(r.deadline, today);
    if (ds.state !== 'المهلة قربت' && ds.state !== 'فاتت المهلة') continue;
    const ins = D.db.prepare('INSERT OR IGNORE INTO collect_log (party, invoice, cur, stage, due, days_late, at, by_user, note) VALUES (?,?,?,?,?,?,?,?,?)').run('INS', r.code, r.cur, ds.state, String(r.deadline || ''), 0, now(), 'النظام', null);
    if (!ins.changes) continue; sent++;
    const ids = NT.staffExact(['admin', 'acc_mgr', 'operations']);
    try { NT.safe(() => NT.notify(ids, { title: 'مطالبة تأمين: ' + ds.state, body: 'المطالبة ' + r.claim_no + ' (' + r.company + ') — ' + ds.state + (r.deadline ? ' — المهلة ' + r.deadline : '') + ' — ' + r.amount + ' ' + (r.cur || 'EGP'), url: '/staff/#/insurance', tag: 'insdl-' + r.code, type: 'insurance' })); } catch (e) {}
  }
  // سطر واحد كل دورة — عشان «شغال؟» يبقى رقم مش جدال
  try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' ins-sweep: scanned=' + rows.length + ' notified=' + sent + '\n'); } catch (e) {}
  return { ok: true, checked: rows.length, sent: sent };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  ensure();
  const ip = (req.socket && req.socket.remoteAddress) || null;
  const wrap = (fn) => { try { return fn(); } catch (e) { if (e.status === 404) throw nf(e.message); if (e.status === 403) throw forbid(e.message); throw bad(e.message); } };
  if (p[0] === 'ins-claims') {
    if (method === 'GET' && !p[1]) return send(res, 200, { rows: list({ op: null }) }), true;
    if (method === 'GET' && p[1]) { const row = D.db.prepare('SELECT * FROM ins_claims WHERE code=?').get(String(p[1])); if (!row) throw nf('المطالبة غير موجودة'); return send(res, 200, view(row)), true; }
    if (method === 'POST' && !p[1]) { const b = (await readBody(req, 8000)) || {}; return send(res, 200, wrap(() => create({ op: b.op, claim_no: b.claim_no, company: b.company, amount: b.amount, cur: b.cur, deadline: b.deadline, docs_required: b.docs_required, note: b.note, user: u, ip }))), true; }
    if (method === 'POST' && p[1]) { const b = (await readBody(req, 8000)) || {}; return send(res, 200, wrap(() => update({ code: p[1], status: b.status, docs: b.docs, note: b.note, amount: b.amount, deadline: b.deadline, user: u, ip }))), true; }
  }
  return false;
}

// المشغّل: كل ٦ ساعات، unref — المهل بالأيام والتكرار idempotent (INSERT OR IGNORE في collect_log).
let _timer = null;
function startJobs(ms) {
  if (_timer) return _timer;
  _timer = setInterval(() => { try { sweepDeadlines(); } catch (e) {} }, ms || 6 * 60 * 60 * 1000);
  if (_timer.unref) _timer.unref();
  return _timer;
}
module.exports = { ensure, route, list, view, create, update, deadlineState, canMove, sweepDeadlines, startJobs, STATUS };
