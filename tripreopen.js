'use strict';
// tripreopen.js — بند ٤٥٦: إعادة فتح نقلة مقفولة ماليًا برسالة وسبب.
// نفس نمط ownerlock.js (عمود سبب + مين + امتى + UPDATE بسبب) — بس على النقلة بدل دفعة المالك.
// قواعد الأمان: مفيش إعادة فتح بلا سبب مكتوب، ومفيش إعادة فتح لو فيه فاتورة صادرة على النقلة
// (الفلوس اتحركت — لازم تتلغي/تتراجع الأول)، وكل إعادة فتح بتتسجل في التدقيق باسم صاحبها.
const D = require('./db');

try {
  const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name));
  // 2026-12-21 (قرار main): reopen_count مش عمود مخزّن — بيتشتق COUNT من أحداث إعادة الفتح في التدقيق.
  // reopen_reason/reopened_at/reopened_by موجودين في schema.sql + schema-cols.json (والسطر ده شبكة أمان لقاعدة قديمة).
  for (const [n, t] of [['reopen_reason', 'TEXT'], ['reopened_at', 'TEXT'], ['reopened_by', 'TEXT']]) if (!have.has(n)) D.db.exec(`ALTER TABLE operations ADD COLUMN ${n} ${t}`);
} catch (e) { /* الجدول لسه ما اتعملش */ }

const CLOSED = ['مقفلة مالياً'];
const N = (x) => (x == null || x === '' ? 0 : Number(x) || 0);

function reopenCount(opCode) {
  try { return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='trip_reopen' AND entity='operations' AND code=?").get(String(opCode || '')).c || 0; } catch (e) { return 0; }
}
function state(opCode) {
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  const o = D.db.prepare('SELECT code,status,reopen_reason,reopened_at,reopened_by FROM operations WHERE code=?').get(String(opCode || ''));
  if (!o) return null;
  let invoices = [];
  try { invoices = D.db.prepare("SELECT invoice_no,status,total FROM invoices WHERE op_code=? AND COALESCE(status,'')<>'ملغاة'").all(o.code); } catch (e) { invoices = []; }
  return { code: o.code, status: o.status, closed: CLOSED.includes(String(o.status || '')), reopen_reason: o.reopen_reason || null, reopened_at: o.reopened_at || null, reopened_by: o.reopened_by || null, reopen_count: reopenCount(o.code), invoices, can_reopen: CLOSED.includes(String(o.status || '')) && invoices.length === 0 };
}

function reopen({ opCode, reason, user }) {
  const o = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode || ''));
  if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  if (!CLOSED.includes(String(o.status || ''))) { const e = new Error('النقلة مش مقفولة ماليًا — مفيش حاجة تتفتح'); e.status = 400; throw e; }
  const why = String(reason || '').trim();
  if (why.length < 10) { const e = new Error('اكتب سبب إعادة الفتح (١٠ حروف على الأقل) — بيتحفظ على النقلة وفي سجل التدقيق'); e.status = 400; throw e; }
  let inv = [];
  try { inv = D.db.prepare("SELECT invoice_no,status FROM invoices WHERE op_code=? AND COALESCE(status,'')<>'ملغاة'").all(o.code); } catch (e) { inv = []; }
  if (inv.length) { const e = new Error('على النقلة فاتورة ' + inv.map((x) => x.invoice_no + ' (' + x.status + ')').join('، ') + ' — ألغي/تراجع الفاتورة الأول، وبعدها افتح النقلة.'); e.status = 409; e.invoices = inv; throw e; }
  const at = new Date().toISOString(), by = String((user && (user.name || user.username)) || 'system');
  D.tx(() => {
    D.db.prepare("UPDATE operations SET status='تم التسليم', reopen_reason=?, reopened_at=?, reopened_by=? WHERE code=?").run(why.slice(0, 400), at, by, o.code);
    try { D.audit((user && user.username) || 'system', 'trip_reopen', 'operations', o.code, { from: o.status, to: 'تم التسليم', reason: why.slice(0, 200) }); } catch (e) {}
    // UJ-MONEY-EV-01 (2026-12-22): القفل المالي اتفتح — حدث المرحلة ١٥ بيتلغى (void) عشان السجل ما يقولش «مقفولة» والقفل التاني يتسجل.
    try { require('./stages').voidStage(o.code, 15, { user: by, reason: why }); } catch (e) { console.error('reopen voidStage ' + o.code + ': ' + (e && e.message)); }
  });
  return { ok: true, code: o.code, from: o.status, to: 'تم التسليم', reason: why, by, at, reopen_count: reopenCount(o.code) };
}

async function route({ req, res, p, method, u, send, readBody, forbid, bad, nf }) {
  if (p[0] !== 'trip-reopen') return false;
  const role = String((u && u.role) || '');
  if (!['admin', 'executive', 'acc_mgr', 'accountant'].includes(role)) throw forbid('إعادة فتح نقلة مقفولة للحسابات والإدارة.');
  if (method === 'GET' && p[1]) { const s = state(decodeURIComponent(p[1])); if (!s) throw nf('النقلة غير موجودة'); send(res, 200, s); return true; }
  if (method === 'POST' && p[1]) { const b = await readBody(req); send(res, 200, reopen({ opCode: decodeURIComponent(p[1]), reason: b.reason, user: u })); return true; }
  throw nf();
}

module.exports = { CLOSED, state, reopen, reopenCount, route };
