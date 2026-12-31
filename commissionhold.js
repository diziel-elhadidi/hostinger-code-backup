'use strict';
// حجز عمولة ديزل الأول من كل تحصيل (قاعدة ٥ — قرار محمد، todo-01M9W4X575TQDC7S7SEQTESWK1).
// الفكرة: أي مبلغ بيتحصّل على نقلة، أول حاجة بتتحجز منه عمولة ديزل. اللي بيفضل هو المتاح لصاحب العربية.
// الموديول مابيحددش «العمولة» كام — دي بتيجي من اللي بينادي (commission_amt أو الفرق، حسب نوع العميل)،
// عشان الحساب يفضل في compute.js ومكان واحد.
// الجدول بيتعمل من الموديول نفسه، زي paylink.js.
// __lazyDb: db.js بيستدعي ensure() بتاعنا وقت تحميله — require مباشر هنا بيعمل دورة (ownerlock→db→ownerlock)
// ويوصل لتصدير فاضي. القراءة تتأجل لحد أول استخدام.
let __D = null; const D = new Proxy({}, { get: (t, k) => { if (!__D) __D = require('./db'); return __D[k]; } });

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = (v) => (+v || 0);
const now = () => new Date().toISOString();

function err(msg, status, code) {
  const e = new Error(msg);
  e.status = status || 400;
  if (code) e.code = code;
  return e;
}

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS commission_holds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    due REAL NOT NULL,
    reserved REAL NOT NULL DEFAULT 0,
    released REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ساري',
    opened_at TEXT NOT NULL,
    opened_by TEXT,
    updated_at TEXT,
    updated_by TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS commission_holds_op ON commission_holds(operation);`);
  _ready = true;
}

function row(opCode) {
  try {
    ensure();
    return D.db.prepare("SELECT * FROM commission_holds WHERE operation=?").get(String(opCode || '')) || null;
  } catch (e) { require('./moneyfail').throwMoney('commissionhold.js:46', e, { op: String(opCode || '') }); }   // كان return null: حجز قايم يبان مش قايم
}

// بيفتح حجز للعمولة على النقلة. idempotent: لو مفتوح مابيغيّرش المبلغ المستحق.
function open(opCode, due, currency, user) {
  ensure();
  const code = String(opCode || '');
  const d = r2(N(due));
  if (!code) throw err('كود النقلة مطلوب', 400, 'NO_OP');
  if (d < 0) throw err('العمولة المستحقة مش ممكن تكون سالبة', 400, 'BAD_DUE');
  const cur = row(code);
  if (cur) return { ok: true, duplicate: true, due: N(cur.due), reserved: N(cur.reserved), remaining: r2(N(cur.due) - N(cur.reserved) - N(cur.released)), currency: cur.currency };
  const who = (user && (user.username || user.name)) || 'system';
  D.db.prepare("INSERT INTO commission_holds(operation,currency,due,reserved,released,status,opened_at,opened_by,updated_at,updated_by) VALUES(?,?,?,0,0,'ساري',?,?,?,?)")
    .run(code, String(currency || 'جنيه'), d, now(), who, now(), who);
  try { D.audit(who, 'commission_hold_open', 'operations', code, { due: d, currency: currency || 'جنيه' }); } catch (e) { try { require('./procsafe').note('audit_failed', e, { where: 'commissionhold.js' }); } catch (x) {} }
  return { ok: true, due: d, reserved: 0, remaining: d, currency: String(currency || 'جنيه') };
}

// بيحجز من مبلغ التحصيل لحد ما العمولة تكتمل. بيرجّع اللي اتحجز واللي فضل متاح لصاحب العربية.
function reserve(opCode, amount, user, ref) {
  ensure();
  const code = String(opCode || '');
  const r = row(code);
  if (!r) throw err('مفيش حجز عمولة مفتوح على النقلة ' + code, 400, 'NO_HOLD');
  const amt = r2(N(amount));
  if (!(amt > 0)) throw err('مبلغ التحصيل لازم يكون أكبر من صفر', 400, 'BAD_AMOUNT');
  const due = N(r.due), res = N(r.reserved), rel = N(r.released);
  const need = Math.max(0, r2(due - rel - res));
  const take = Math.min(amt, need);
  const who = (user && (user.username || user.name)) || 'system';
  if (take > 0) {
    D.db.prepare('UPDATE commission_holds SET reserved=?, updated_at=?, updated_by=? WHERE operation=?').run(r2(res + take), now(), who, code);
    try { D.audit(who, 'commission_hold_reserve', 'operations', code, { amount: amt, reserved_now: r2(take), reserved_total: r2(res + take), due, ref: ref || null }); } catch (e) { try { require('./procsafe').note('audit_failed', e, { where: 'commissionhold.js' }); } catch (x) {} }
  }
  const reservedTotal = r2(res + take);
  const remaining = Math.max(0, r2(due - rel - reservedTotal));
  return {
    ok: true, amount: amt, reserved_now: r2(take), reserved: reservedTotal, due, remaining,
    covered: remaining <= 0.009, owner_share: r2(Math.max(0, amt - take)), currency: r.currency,
  };
}

// حالة الحجز من غير أي كتابة
function state(opCode) {
  const r = row(opCode);
  if (!r) return { exists: false, due: 0, reserved: 0, released: 0, remaining: 0, covered: false, currency: null };
  const remaining = Math.max(0, r2(N(r.due) - N(r.released) - N(r.reserved)));
  return { exists: true, due: N(r.due), reserved: N(r.reserved), released: N(r.released), remaining, covered: remaining <= 0.009, currency: r.currency, status: r.status };
}

// المتاح لصاحب العربية من مبلغ متحصّل: بعد ما العمولة تتحجز
function ownerShare(opCode, collected) {
  const s = state(opCode);
  const c = r2(N(collected));
  if (!s.exists) return { amount: c, reserved_now: 0, note: 'مفيش حجز عمولة — المبلغ كله متاح' };
  const take = Math.min(c, s.remaining);
  return { amount: r2(Math.max(0, c - take)), reserved_now: r2(take), note: take > 0 ? 'اتحجزت عمولة أول' : '' };
}

// إفراج عن جزء من الحجز (تنازل عن عمولة) — مسؤول مالي بسبب مكتوب
function release(opCode, amount, u, reason) {
  ensure();
  const code = String(opCode || '');
  const r = row(code);
  if (!r) throw err('مفيش حجز عمولة على النقلة ' + code, 400, 'NO_HOLD');
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  if (!boss) throw err('الإفراج عن حجز العمولة لمدير النظام أو مسؤول الحسابات', 403, 'FORBIDDEN');
  const why = String(reason || '').trim();
  if (why.length < 5) throw err('اكتب سبب الإفراج (٥ حروف على الأقل)', 400, 'REASON');
  const amt = r2(N(amount));
  const free = Math.max(0, r2(N(r.reserved) - N(r.released)));
  if (!(amt > 0) || amt > free + 0.009) throw err('مبلغ الإفراج أكبر من المحجوز (' + free + ')', 400, 'BAD_AMOUNT');
  const who = (u && (u.username || u.name)) || 'system';
  D.db.prepare('UPDATE commission_holds SET released=?, updated_at=?, updated_by=? WHERE operation=?').run(r2(N(r.released) + amt), now(), who, code);
  try { D.audit(who, 'commission_hold_release', 'operations', code, { amount: amt, reason: why.slice(0, 300), released_total: r2(N(r.released) + amt) }); } catch (e) { try { require('./procsafe').note('audit_failed', e, { where: 'commissionhold.js' }); } catch (x) {} }
  return { ok: true, released: r2(N(r.released) + amt), state: state(code) };
}

module.exports = { ensure, open, reserve, state, ownerShare, release };
