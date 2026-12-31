'use strict';
// ============================================================================
// exprules.js — قاعدة المصروف: صورة إيصال + اعتماد + مين صرفه ≠ مين اعتمده
// قرار محمد ٣١ ديسمبر ٢٠٢٦ (عبر main): «يكون فيه تصوير للمصروفات وتتكتب» — على أي مصروف،
// مش المصاريف الحكومية بس.
//
// القواعد:
//  ١) مفيش اعتماد من غير صورة إيصال (`expenses.receipt`). المحاولة ⇒ ٤٠٩ بسبب مكتوب.
//  ٢) اللي صرف المصروف مايعتمدوش لنفسه (`spent_by` أو `requested_by` ≠ المعتمد).
//  ٣) المعتمد بس هو اللي بيتحسب في الحساب وتكلفة النقلة — وده **موجود أصلًا** في compute.js
//     (السطور ٩٥٤ و٩٨١ و١١٠١ بتاخد status === 'معتمد' بس) فمفيش رقم بيتغيّر هنا.
//  ٤) الاعتماد بيتسجل باسم المعتمد ووقته (decided_by/decided_at) + تدقيق.
//
// الموديول ده **بوابة** بس: مابيغيّرش أي حساب، بيمنع اعتماد ناقص.
// ============================================================================
const D = require('./db');
const AL = require('./actionlog');

const APPROVED = 'معتمد';
const PENDING = 'بانتظار الاعتماد';
const REJECTED = 'مرفوض';
const DECIDE_ROLES = ['acc_mgr', 'admin', 'executive', 'ops_mgr'];

let _ready = false;
function ensure() {
  if (_ready) return;
  for (const c of ['receipt TEXT', 'spent_by TEXT', 'receipt_at TEXT']) {
    try { D.db.exec('ALTER TABLE expenses ADD COLUMN ' + c); } catch (e) { /* موجود */ }
  }
  _ready = true;
}

function rowOf(code) {
  ensure();
  const r = D.db.prepare('SELECT * FROM expenses WHERE code=?').get(String(code || ''));
  if (!r) { const e = new Error('المصروف ' + code + ' غير موجود'); e.status = 404; throw e; }
  return r;
}

const hasReceipt = (ex) => !!(ex && String(ex.receipt || '').trim());

// بوابة الاعتماد — بترمي لو الاعتماد ناقص. db.update بيناديها قبل أي تحويل لـ«معتمد».
function guardApprove(code, username) {
  const ex = rowOf(code);
  if (String(ex.status || '') === APPROVED) return { approved: false, already: true };
  if (!hasReceipt(ex)) {
    const e = new Error('المصروف ' + code + ' محتاج صورة إيصال قبل الاعتماد — ارفع الصورة واكتب المبلغ');
    e.status = 409; e.code = 'EXP_NO_RECEIPT'; throw e;
  }
  const spender = String(ex.spent_by || ex.requested_by || '').trim();
  const who = String(username || '').trim();
  if (spender && who && spender === who) {
    const e = new Error('اللي صرف المصروف مايعتمدوش لنفسه — لازم يعتمده حد تاني (المدير المسؤول)');
    e.status = 403; e.code = 'EXP_SELF_APPROVE'; throw e;
  }
  return { approved: true, spender: spender || null, by: who || null, at: D.now() };
}

function attachReceipt(code, opts) {
  ensure(); opts = opts || {};
  const ex = rowOf(code);
  const file = String(opts.file || '').trim();
  if (!file) { const e = new Error('صورة الإيصال مطلوبة'); e.status = 400; throw e; }
  const amt = opts.amount != null ? Math.round((Number(opts.amount) + Number.EPSILON) * 100) / 100 : null;
  if (amt != null && !(amt > 0)) { const e = new Error('المبلغ لازم يكون أكبر من صفر'); e.status = 400; throw e; }
  const patch = { receipt: file, receipt_at: D.now() };
  if (amt != null) patch.amount = amt;
  if (opts.spent_by) patch.spent_by = String(opts.spent_by).slice(0, 60);
  if (amt != null && String(ex.amount || '') !== '' && Number(ex.amount) !== amt) patch.amount_before = Number(ex.amount);
  D.update('expenses', code, patch, opts.actor || null);
  alog({ username: opts.actor, action: 'expense_receipt', entity: 'expenses', entity_id: String(code), item_code: code, detail: JSON.stringify({ receipt: file, amount: amt }) });
  return { ok: true, expense: rowOf(code) };
}

function alog(o) { try { AL.log(o); } catch (e) { } }

// هل المصروف ده بيتحسب؟ — مصدر واحد للسؤال
const counted = (ex) => String((ex && ex.status) || '') === APPROVED;

async function route(ctx) {
  const { res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'expense-receipt') return false;
  if (!u) throw forbid('سجّل الدخول');
  if (method === 'POST' && p[1]) {
    const code = decodeURIComponent(p[1]);
    const b = await readBody(req0(ctx));
    try { return send(res, 200, attachReceipt(code, { file: b.file || b.receipt, amount: b.amount, spent_by: b.spent_by, actor: u.username })), true; }
    catch (e) { if (e.status === 404) throw e; throw bad(e.message); }
  }
  if (method === 'GET' && p[1]) {
    const ex = rowOf(decodeURIComponent(p[1]));
    return send(res, 200, { code: ex.code, amount: Number(ex.amount) || 0, status: ex.status || '', receipt: ex.receipt || '', receipt_at: ex.receipt_at || '', spent_by: ex.spent_by || '', requested_by: ex.requested_by || '', decided_by: ex.decided_by || '', decided_at: ex.decided_at || '', counted: counted(ex) }), true;
  }
  throw nf();
}
function req0(ctx) { return ctx.req || {}; }

module.exports = { route, ensure, guardApprove, attachReceipt, counted, hasReceipt, rowOf, APPROVED, PENDING, REJECTED, DECIDE_ROLES };
