'use strict';
// قفل الفترات (قرار محمد ٩ ديسمبر ٢٠٢٦ عبر Main):
//   بعد قفل شهر ممنوع أي تعديل رجعي على قيوده. أي تصحيح يتسجل قيد جديد في الشهر المفتوح
//    ومكتوب عليه أنه تصحيح لشهر كذا (ledger.corrects_month)، وكل قفل/فتح/تصحيح يُسجَّل في audit.
//    التنفيذ على مستوى الداتابيز (triggers) حتى يمر عليها أي مسار كتابة، لا مسارًا مسارًا.
const D = require('./db');

const GUARDED = [
  ['ledger', 'date', 'ins_upd_del'],
  ['expenses', 'date', 'ins_upd_del'],
  ['custody', 'date', 'ins_upd_del'],
  ['rent_bills', 'date', 'ins_upd_del'],
  ['tax_payments', 'date', 'ins_upd_del'],
  ['bol_payments', 'paid_at', 'ins_upd_del'],
  ['bol_payments', 'created_at', 'ins_upd_del'],
  ['installment_payments', 'paid_at', 'ins_upd_del'],
  ['repair_payments', 'date', 'ins_upd_del'],
  ['agent_payouts', 'date', 'ins_upd_del'],
  ['operations', 'settled_at', 'upd_only'],
  ['operations', 'delivery_date', 'upd_only'],
];

const MSG = 'الفترة مقفولة: هذا الشهر أُقفل، ولا يمكن تعديل قيد فيه بأثر رجعي. سجّل تصحيحًا في الشهر المفتوح واكتب أنه تصحيح للشهر المقفول.';

function hasTable(t) { try { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t); } catch (e) { return false; } }
function hasCol(t, c) { try { return D.db.prepare('PRAGMA table_info(' + t + ')').all().some(r => r.name === c); } catch (e) { return false; } }

function ensure() {
  D.db.exec("CREATE TABLE IF NOT EXISTS period_locks(month TEXT PRIMARY KEY, locked_by TEXT, locked_at TEXT, note TEXT)");
  if (hasTable('ledger')) {
    if (!hasCol('ledger', 'corrects_month')) { try { D.db.exec('ALTER TABLE ledger ADD COLUMN corrects_month TEXT'); } catch (e) {} }
    if (!hasCol('ledger', 'correction_note')) { try { D.db.exec('ALTER TABLE ledger ADD COLUMN correction_note TEXT'); } catch (e) {} }
  }
  const locked = (col) => "EXISTS (SELECT 1 FROM period_locks WHERE month = substr(" + col + ",1,7))";
  const ok = (col) => col + " IS NOT NULL AND " + col + " <> ''";
  for (const [t, c, mode] of GUARDED) {
    if (!hasTable(t) || !hasCol(t, c)) continue;
    const n = (t + '_' + c).replace(/[^a-z_]/g, '_');
    const del = 'DROP TRIGGER IF EXISTS ';
    try {
      if (mode === 'ins_upd_del') {
        D.db.exec(del + 'pl_' + n + '_i'); D.db.exec(del + 'pl_' + n + '_u'); D.db.exec(del + 'pl_' + n + '_d');
        D.db.exec("CREATE TRIGGER pl_" + n + "_i BEFORE INSERT ON " + t + " WHEN " + ok('NEW.' + c) + " AND " + locked('NEW.' + c) + " BEGIN SELECT RAISE(ABORT, '" + MSG + "'); END");
        D.db.exec("CREATE TRIGGER pl_" + n + "_u BEFORE UPDATE ON " + t + " WHEN " + ok('NEW.' + c) + " AND " + locked('NEW.' + c) + " BEGIN SELECT RAISE(ABORT, '" + MSG + "'); END");
        D.db.exec("CREATE TRIGGER pl_" + n + "_d BEFORE DELETE ON " + t + " WHEN " + ok('OLD.' + c) + " AND " + locked('OLD.' + c) + " BEGIN SELECT RAISE(ABORT, '" + MSG + "'); END");
      } else {
        D.db.exec(del + 'pl_' + n + '_u');
        D.db.exec("CREATE TRIGGER pl_" + n + "_u BEFORE UPDATE ON " + t + " WHEN NEW." + c + " IS NOT OLD." + c + " AND " + ok('NEW.' + c) + " AND " + locked('NEW.' + c) + " BEGIN SELECT RAISE(ABORT, '" + MSG + "'); END");
      }
    } catch (e) { console.error('periodlock trigger ' + t + '.' + c + ': ' + e.message); }
  }
  return true;
}

function isLocked(date) {
  const m = String(date || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(m)) return false;
  try { return !!D.db.prepare('SELECT 1 FROM period_locks WHERE month=?').get(m); } catch (e) { return false; }
}
function assertOpen(date) {
  // 2026-12-21: warngate — off (افتراضي) بيحافظ على السلوك القديم بالحرف.
  const _m = String(date || '').slice(0, 7);
  const g = require('./warngate').gate('periodlock', isLocked(date), _m, { date: String(date || ''), month: _m });
  if (g.ok === false) { const e = new Error(MSG); e.status = 400; e.code = 'PERIOD_LOCKED'; throw e; }
  return true;
}
function months() { try { return D.db.prepare('SELECT month, locked_by, locked_at, note FROM period_locks ORDER BY month DESC').all(); } catch (e) { return []; } }

function pendingIn(month) {
  const out = { ledger: 0, expenses: 0 };
  try { out.ledger = D.db.prepare("SELECT COUNT(*) c FROM ledger WHERE 1=1" + (D.hasTestCol('ledger') ? " AND CAST(COALESCE(is_test,0) AS INTEGER)=0" : '') + " AND substr(date,1,7)=? AND review='بانتظار الاعتماد' AND COALESCE(void,'')<>'نعم'").get(month).c; } catch (e) { try { require('./procsafe').note('silent_read_failed', e, { where: 'periodlock.js:71' }); } catch (z) { console.error('periodlock.js:71: قراءة فشلت في السكوت — ' + String((e && e.message) || e)); } }
  try { out.expenses = D.db.prepare("SELECT COUNT(*) c FROM expenses WHERE 1=1" + (D.hasTestCol('expenses') ? " AND CAST(COALESCE(is_test,0) AS INTEGER)=0" : '') + " AND substr(date,1,7)=? AND status='بانتظار الاعتماد'").get(month).c; } catch (e) {}
  return out;
}

function lock(u, month, note) {
  if (!/^\d{4}-\d{2}$/.test(String(month || ''))) { const e = new Error('اكتب الشهر بصيغة YYYY-MM'); e.status = 400; e.userMessage = e.message; throw e; }
  const p = pendingIn(month); const n = (p.ledger || 0) + (p.expenses || 0);
  if (n) { const e = new Error('لا يمكن إقفال هذا الشهر وفيه ' + n + ' حركة لا تزال بانتظار الاعتماد (' + p.ledger + ' قيد · ' + p.expenses + ' مصروف) — اعتمدها أو ارفضها الأول.'); e.status = 400; e.userMessage = e.message; throw e; }
  // 2026-12-18 (قرار محمد: «الإقفال الشهري يشترط مطابقة بنكية»): لا إقفال قبل أن يكون لكل حساب بنكي شغّال
  // كشف يغطي الشهر وكل سطوره مطابقة أو متجاهلة. القاعدة في bankrecon.js.
  let _rp = [];
  try { _rp = require('./bank').reconProblems(month); } catch (e) { _rp = []; }
  if (_rp.length) { const e = new Error('لا يمكن إقفال هذا الشهر قبل المطابقة البنكية: ' + _rp.map((x) => x.msg).join(' · ')); e.status = 400; e.userMessage = e.message; throw e; }
  D.db.prepare('INSERT INTO period_locks(month,locked_by,locked_at,note) VALUES(?,?,?,?) ON CONFLICT(month) DO UPDATE SET locked_by=excluded.locked_by, locked_at=excluded.locked_at, note=excluded.note').run(month, u.username, D.now(), String(note || '').slice(0, 300));
  D.audit(u.username, 'period_lock', 'period_locks', month, { note: String(note || '').slice(0, 300) });
  D.bump(); return months();
}

function unlock(u, month, reason) {
  const why = String(reason || '').trim();
  if (why.length < 3) { const e = new Error('سبب فتح الفترة مطلوب (3 أحرف على الأقل)'); e.status = 400; e.userMessage = e.message; throw e; }
  const r = D.db.prepare('DELETE FROM period_locks WHERE month=?').run(month);
  D.audit(u.username, 'period_unlock', 'period_locks', month, { reason: why.slice(0, 300), existed: !!r.changes });
  D.bump(); return months();
}


function throwU(msg) { const e = new Error(msg); e.status = 400; e.userMessage = msg; throw e; }

// تصحيح لشهر مقفول: قيد جديد بتاريخ الشهر المفتوح، معلَّم بالشهر الذي يصححه، ويتبع نفس دورة الاعتماد
function correct(u, b) {
  const month = String((b && b.month) || '').trim(), party = String((b && b.party) || '').trim();
  const type = String((b && b.type) || '').trim(), amt = Number((b && b.amount) || 0), note = String((b && b.note) || '').trim();
  if (!/^\d{4}-\d{2}$/.test(month)) throwU('اختر الشهر الذي تصحّحه');
  const p = D.db.prepare('SELECT code,name FROM parties WHERE 1=1' + D.noTest('parties') + ' AND code=?').get(party);
  if (!p) throwU('كود الطرف غير موجود');
  if (!['تحصيل من عميل', 'سداد لمورد', 'فاتورة عميل', 'فاتورة مورد'].includes(type)) throwU('نوع التصحيح لازم يكون تحصيل من عميل أو سداد لمورد أو فاتورة عميل أو فاتورة مورد');
  if (!(amt > 0)) throwU('اكتب مبلغ أكبر من صفر');
  if (note.length < 3) throwU('اكتب سبب التصحيح (3 أحرف على الأقل)');
  const today = D.now().slice(0, 10);
  if (isLocked(today)) throwU('الشهر الحالي نفسه مقفول — افتحه الأول قبل ما تسجل تصحيح');
  let code = null;
  for (let i = 0; i < 6 && !code; i++) {
    const n = D.db.prepare("SELECT COALESCE(MAX(CAST(substr(code,4) AS INTEGER)),0)+1 c FROM ledger WHERE 1=1" + D.noTest('ledger') + " AND code LIKE 'TX-%'").get().c;
    const cand = 'TX-' + String(n).padStart(5, '0');
    try {
      D.db.prepare('INSERT INTO ledger(code,date,type,party,net,currency,notes,review,corrects_month,correction_note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(cand, today, type, party, amt, 'جنيه', note, 'بانتظار الاعتماد', month, note, u.username, D.now());
      code = cand;
    } catch (e) { if (!/UNIQUE|PRIMARY/i.test(e.message)) throw e; }
  }
  if (!code) throwU('مقدرتش أحجز رقم قيد — جرّب تاني');
  D.audit(u.username, 'period_correction', 'ledger', code, { corrects_month: month, party: party, type: type, amount: amt, note: note.slice(0, 300) });
  D.bump();
  return { code: code, month: month, party: party, amount: amt };
}
async function route(ctx) {
  try { return await route0(ctx); } catch (e) { try { require('fs').appendFileSync('/tmp/pl_err.log', new Date().toISOString() + ' ' + (e && e.stack || e) + '\n'); } catch (e2) {} throw e; }
}
async function route0(ctx) {
  const { res, p, method, send, readBody, bad, forbid, u } = ctx;
  if (p[0] !== 'periodlock') return false;
  if (!u) throw forbid('سجّل الدخول');
  const SC = require('./scope');
  const _canLock = SC.top(u) || SC.moneyBoss(u);
  if (!_canLock && p[1] !== 'correct' && method !== 'GET') throw forbid('قفل الفترات للإدارة ومدير الحسابات بس');
  if (method === 'GET' && !p[1]) { if (!_canLock && !require('./extras').isFin(u)) throw forbid('قفل الفترات للمالية والإدارة بس'); return send(res, 200, { months: months() }), true; }
  if (method === 'GET' && p[1] === 'check') { const d = String((new URL('http://x' + (ctx.url || '/'))).searchParams.get('date') || ''); return send(res, 200, { date: d, locked: isLocked(d) }), true; }
  let b = {}; if (method === 'POST') { try { b = (await readBody(ctx.req)) || {}; } catch (e) { b = {}; } }
  const call = (fn) => { try { return fn(); } catch (e) { if (e && e.userMessage) throw bad(e.userMessage); throw e; } };
  if (method === 'POST' && p[1] === 'lock') { return send(res, 200, { ok: true, months: call(() => lock(u, b.month, b.note)) }), true; }
  if (method === 'POST' && p[1] === 'correct') { if (!_canLock && !require('./extras').isFin(u)) throw forbid('تسجيل التصحيح للحسابات والإدارة بس'); return send(res, 200, { ok: true, correction: call(() => correct(u, b)) }), true; }
  if (method === 'POST' && p[1] === 'unlock') { return send(res, 200, { ok: true, months: call(() => unlock(u, b.month, b.reason)) }), true; }
  throw bad('مسار غير معروف');
}

module.exports = { ensure, isLocked, assertOpen, months, lock, unlock, correct, pendingIn, route, MSG };
