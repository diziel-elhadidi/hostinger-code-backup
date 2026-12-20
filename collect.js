'use strict';
// ============================================================================
// collect.js — حالات السداد والمطالبة (قرار محمد ١٩ ديسمبر ٢٠٢٦، عبر main)
// ١) حالة كل فاتورة محسوبة أوتوماتيك من المبالغ وتاريخ الاستحقاق — مش إدخال يدوي:
//    مدفوع · جزئي · لم يدفع · متأخر · موقوف.
// ٢) مسؤول مطالبة على العميل/الفاتورة، وإشعار قبل الميعاد + إشعار تأخير + مهل تصعيد: تذكير ← تحذير ← إيقاف.
// ============================================================================
const D = require('./db');
const AL = require('./actionlog');

let ready = false;
function ensure() {
  if (ready) return;
  const pcols = [['collect_owner', 'TEXT'], ['collect_stop', 'TEXT'], ['collect_stop_at', 'TEXT'], ['collect_stop_reason', 'TEXT']];
  try { const have = new Set(D.db.prepare('PRAGMA table_info(parties)').all().map((r) => r.name)); for (const [c, t] of pcols) if (!have.has(c)) D.db.exec('ALTER TABLE parties ADD COLUMN ' + c + ' ' + t); } catch (e) {}
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS collect_log (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, invoice TEXT NOT NULL, cur TEXT, stage TEXT NOT NULL, due TEXT, days_late INTEGER, at TEXT, by_user TEXT, note TEXT, UNIQUE(party, invoice, cur, stage, due))");
    D.db.exec('CREATE INDEX IF NOT EXISTS collect_log_p ON collect_log(party)');
  } catch (e) {}
  ready = true;
}
const N = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const todayISO = () => { try { return require('./compute').computeAll().today; } catch (e) { return new Date().toISOString().slice(0, 10); } };
const dayDiff = (due, today) => { const a = Date.parse(String(due || '').slice(0, 10) + 'T00:00:00Z'), b = Date.parse(String(today || '').slice(0, 10) + 'T00:00:00Z'); if (!isFinite(a) || !isFinite(b)) return null; return Math.round((b - a) / 86400000); };
const err = (s, m) => { const e = new Error(m); e.status = s; return e; };

// حالات السداد — دالة نقية تتاختبر لوحدها
const STATUS = { PAID: 'مدفوع', PART: 'جزئي', UNPAID: 'لم يدفع', LATE: 'متأخر', STOP: 'موقوف' };
function statusOf(iv, today, stopped) {
  const remaining = round2(iv.remaining);
  if (remaining <= 0) return { status: STATUS.PAID, days_late: 0, stage: '' };
  const late = iv.due ? dayDiff(iv.due, today) : 0;
  const days = late == null ? 0 : late;
  if (stopped) return { status: STATUS.STOP, days_late: Math.max(0, days), stage: 'إيقاف' };
  if (days > 0) return { status: STATUS.LATE, days_late: days, stage: stageOf(days) };
  return { status: iv.paid > 0 ? STATUS.PART : STATUS.UNPAID, days_late: 0, stage: '' };
}
// مهل التصعيد: تذكير (قبل الميعاد) ← تأخير ← تحذير (٧ أيام) ← إيقاف (١٤ يوم)
function stageOf(daysLate, remindDays) {
  const d = Number(daysLate) || 0;
  if (d <= 0) return Number(remindDays) > 0 ? 'تذكير' : '';
  if (d >= 14) return 'إيقاف';
  if (d >= 7) return 'تحذير';
  return 'تأخير';
}
// فواتير العميل بحالتها — من كشف الحساب نفسه (نفس أرقام المحاسبة)
function invoicesOf(code, curArg) {
  ensure();
  const K = require('./compute');
  const st = K.statement(code, curArg || 'EGP');
  const p = (K.computeAll().maps.par || new Map()).get(String(code || '')) || {};
  const stopped = String(p.collect_stop || '') === 'نعم';
  const today = todayISO();
  const lines = (st && st.lines) || [];
  const invs = lines.filter((l) => N(l.invoice) > 0).map((l) => ({ invoice: l.code || l.operation || '', operation: l.operation || l.code || '', type: l.type || '', date: l.date || null, due: l.due || null, amount: round2(N(l.invoice)), paid: 0, remaining: round2(N(l.invoice)) }))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  let pool = lines.reduce((s, l) => s + N(l.payment), 0);
  for (const iv of invs) { const use = Math.min(pool, iv.amount); pool -= use; iv.paid = round2(use); iv.remaining = round2(iv.amount - use); }
  return invs.map((iv) => Object.assign(iv, statusOf(iv, today, stopped), { client: code, cur: curArg || 'EGP', owner: p.collect_owner || '', stopped: stopped }));
}
function clientRows(code) {
  const K = require('./compute'); const p = (K.computeAll().maps.par || new Map()).get(String(code || '')) || {};
  const curs = new Set(['EGP']); try { for (const c of (p._cur ? p._cur.keys() : [])) curs.add(c); } catch (e) {}
  const rows = []; for (const c of curs) { try { rows.push(...invoicesOf(code, c)); } catch (e) {} }
  const unpaid = rows.filter((r) => r.remaining > 0);
  return { client: code, name: p.name || '', owner: p.collect_owner || '', stopped: String(p.collect_stop || '') === 'نعم', stop_reason: p.collect_stop_reason || null, credit_limit: N(p.credit_limit), credit_days: N(p.credit_days), invoices: rows, totals: { count: rows.length, unpaid: unpaid.length, due: round2(unpaid.reduce((s, r) => s + r.remaining, 0)), late: round2(unpaid.filter((r) => r.status === STATUS.LATE).reduce((s, r) => s + r.remaining, 0)), max_days_late: unpaid.reduce((m, r) => Math.max(m, r.days_late || 0), 0) } };
}
// مسؤول مطالبة
function setOwner({ client, owner, user, ip }) {
  ensure();
  const p = D.db.prepare('SELECT code, name FROM parties WHERE code=?').get(String(client || '')); if (!p) throw err(404, 'العميل غير موجود');
  const o = String(owner || '').trim();
  D.db.prepare('UPDATE parties SET collect_owner=? WHERE code=?').run(o.slice(0, 120) || null, p.code);
  try { AL.log({ surface: 'api', role: user && user.role, ip: ip || '-', action: 'collect_owner', entity: 'parties', entity_id: p.code, before: null, after: { owner: o }, detail: 'مسؤول مطالبة: ' + o, username: user && user.username }); } catch (e) {}
  try { D.audit(user && user.username, 'collect_owner', 'parties', p.code, { owner: o }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, client: p.code, owner: o };
}
// إيقاف/فك إيقاف الخدمة
function setStop({ client, stop, reason, user, ip }) {
  ensure();
  const p = D.db.prepare('SELECT code FROM parties WHERE code=?').get(String(client || '')); if (!p) throw err(404, 'العميل غير موجود');
  const on = !!stop; const why = String(reason || '').trim();
  if (on && why.length < 3) throw err(400, 'سبب الإيقاف إجباري (٣ حروف على الأقل)');
  D.db.prepare('UPDATE parties SET collect_stop=?, collect_stop_at=?, collect_stop_reason=? WHERE code=?').run(on ? 'نعم' : null, on ? now() : null, on ? why.slice(0, 300) : null, p.code);
  try { D.audit(user && user.username, on ? 'collect_stop' : 'collect_unstop', 'parties', p.code, { reason: why.slice(0, 300) }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, client: p.code, stopped: on };
}
// هل العميل متوقف؟ — تستخدمها بوابة الطلبات الجديدة
function isStopped(code) { try { const r = D.db.prepare('SELECT collect_stop FROM parties WHERE code=?').get(String(code || '')); return !!(r && String(r.collect_stop || '') === 'نعم'); } catch (e) { return false; } }
// دالة نقية: قرار الإيقاف من الأرقام — حد الائتمان، المستحق، أقصى تأخير، ووقف الخدمة اليدوي
function creditCheck({ limit, due, maxDays, stopped, stop_reason }) {
  const L = Number(limit) || 0, D2 = Number(due) || 0, MD = Number(maxDays) || 0;
  if (stopped) return { blocked: true, why: 'الخدمة موقوفة لعدم السداد' + (stop_reason ? ': ' + stop_reason : '') };
  if (L > 0 && D2 > L) return { blocked: true, why: 'تجاوز حد الائتمان — المستحق ' + D2 + ' والحد ' + L };
  if (MD >= 14) return { blocked: true, why: 'تأخر سداد ' + MD + ' يوم — الخدمة بتتوقف بعد ١٤ يوم' };
  return { blocked: false, why: '' };
}
function blockReason(code) {
  try {
    const r = clientRows(code);
    return creditCheck({ limit: r.credit_limit, due: r.totals.due, maxDays: r.totals.max_days_late, stopped: r.stopped, stop_reason: r.stop_reason });
  } catch (e) { return { blocked: false, why: '' }; }
}
// ٢٠٢٦-١٢-١٩ (قرار محمد، بند ٢): مفيش صرف لمستحقات المورد قبل إثبات التسليم — دالة واحدة تستخدمها كل مسارات الصرف
function supplierPayBlock(o) {
  if (!o) return { blocked: false, why: '' };
  const pod = Number(o._pod || o.pod_count || 0);
  if (pod > 0) return { blocked: false, why: '' };
  return { blocked: true, why: 'ممنوع صرف مستحقات المورد على النقلة ' + (o.code || '') + ' قبل رفع إثبات التسليم (POD) — المورد مش مستحق للصرف قبل التسليم وإثباته.' };
}

// المسح اليومي: تذكير قبل الميعاد + تأخير + تصعيد
function sweep({ remindDays, user } = {}) {
  ensure();
  const K = require('./compute'); const c = K.computeAll(); const today = c.today;
  const remind = remindDays == null ? 3 : Number(remindDays);
  const NT = require('./notify');
  let sent = 0;
  for (const p of (c.R.parties || [])) {
    if (!String(p.type || '').startsWith('عميل')) continue;
    let rows = []; try { rows = clientRows(p.code).invoices; } catch (e) { continue; }
    for (const iv of rows) {
      if (iv.remaining <= 0) continue;
      const late = iv.due ? dayDiff(iv.due, today) : null;
      let stage = '';
      if (iv.stopped) stage = '';
      else if (late == null) stage = '';
      else if (late > 0) stage = stageOf(late, 0);
      else if (-late <= remind) stage = 'تذكير';
      if (!stage) continue;
      const ins = D.db.prepare('INSERT OR IGNORE INTO collect_log (party, invoice, cur, stage, due, days_late, at, by_user, note) VALUES (?,?,?,?,?,?,?,?,?)').run(p.code, String(iv.invoice), iv.cur, stage, String(iv.due || ''), iv.days_late || 0, now(), (user && user.username) || 'النظام', null);
      if (!ins.changes) continue;
      sent++;
      const ownerId = (() => { try { const u = p.collect_owner ? D.db.prepare('SELECT id FROM users WHERE username=? OR phone=?').get(p.collect_owner, p.collect_owner) : null; return u ? u.id : null; } catch (e) { return null; } })();
      const ids = ownerId ? [ownerId] : NT.staffExact(['accountant', 'acc_mgr', 'admin']);
      const title = stage === 'تذكير' ? 'فاتورة قبل الميعاد' : stage === 'تأخير' ? 'فاتورة متأخرة' : stage === 'تحذير' ? 'تحذير تحصيل' : 'إيقاف خدمة عميل';
      const body = 'العميل ' + (p.name || p.code) + ' — فاتورة ' + iv.invoice + ' بمبلغ ' + iv.remaining + ' ' + iv.cur + (iv.due ? ' استحقاق ' + iv.due : '') + (iv.days_late ? ' (متأخرة ' + iv.days_late + ' يوم)' : '');
      try { NT.safe(() => NT.notify(ids, { title: title, body: body, url: '/staff/#/party/' + encodeURIComponent(p.code), tag: 'collect-' + stage + '-' + iv.invoice })); } catch (e) {}
      if (stage === 'إيقاف') { try { setStop({ client: p.code, stop: true, reason: 'تأخر سداد ' + iv.days_late + ' يوم على فاتورة ' + iv.invoice, user: user || { username: 'النظام' } }); } catch (e) {} }
    }
  }
  return { ok: true, sent: sent, today: today };
}
function log(code) { ensure(); return D.db.prepare('SELECT party, invoice, cur, stage, due, days_late, at, by_user FROM collect_log WHERE party=? ORDER BY id DESC LIMIT 200').all(String(code || '')); }

// المسح اليومي بيتشغّل مع الإقلاع كل ساعة — التكرار مأمّن بـcollect_log (مفتاح فريد لكل فاتورة/مرحلة/استحقاق)
let timer = null;
function start() {
  if (timer) return;
  const run = () => { try { sweep({}); } catch (e) { console.error('collect tick', e && e.message); } try { require('./insurance').sweepDeadlines(); } catch (e) { console.error('ins deadline tick', e && e.message); } };
  const t0 = setTimeout(run, 120 * 1000); if (t0.unref) t0.unref();
  timer = setInterval(run, 60 * 60 * 1000); if (timer.unref) timer.unref();
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  ensure();
  const ip = (req.socket && req.socket.remoteAddress) || null;
  const wrap = (fn) => { try { return fn(); } catch (e) { if (e.status === 404) throw nf(e.message); if (e.status === 403) throw forbid(e.message); throw bad(e.message); } };
  if (p[0] === 'collect' && method === 'GET' && p[1]) return send(res, 200, wrap(() => (p[2] === 'log' ? { client: p[1], log: log(p[1]) } : clientRows(p[1])))), true;
  if (p[0] === 'collect' && p[1] === 'owner' && method === 'POST') { const b = (await readBody(req, 2000)) || {}; return send(res, 200, wrap(() => setOwner({ client: b.client, owner: b.owner, user: u, ip }))), true; }
  if (p[0] === 'collect' && p[1] === 'stop' && method === 'POST') { const b = (await readBody(req, 2000)) || {}; return send(res, 200, wrap(() => setStop({ client: b.client, stop: !!b.stop, reason: b.reason, user: u, ip }))), true; }
  if (p[0] === 'collect' && p[1] === 'sweep' && method === 'POST') { const b = (await readBody(req, 2000)) || {}; return send(res, 200, wrap(() => sweep({ remindDays: b.remind_days, user: u }))), true; }
  return false;
}

module.exports = { ensure, route, start, supplierPayBlock, creditCheck, statusOf, stageOf, invoicesOf, clientRows, setOwner, setStop, isStopped, blockReason, sweep, log, STATUS };
