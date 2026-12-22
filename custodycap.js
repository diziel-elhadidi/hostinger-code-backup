'use strict';
// custodycap.js — UJ-CUSTODY-CAP
// قرار محمد 2026-12-22 (رسالة 217817210): عهدة التشغيل مسموحة، بس بشرطين مع بعض والأقل هو السقف:
//   ١) amount ≤ ٦٠٪ × client_price  (أجرة النقلة للعميل قبل الضريبة)
//   ٢) amount ≤ paidFor()           (المتحصّل المعتمد فعلًا — نفس تعريف paygate الواحد)
// وكل «مش عارف» = مقفول (نفس قاعدة حارس الصرف: مفيش فتح على العميان).
// الاستثناء الوحيد: العهدة اللي «تُخصم من العميل فقط» — دي مبلغ استلمته الشركة من العميل، مش صرف، فمفيش سقف عليها.
const MAX_PCT = 0.6;
const OUT_SIDES = ['العميل والمورد', 'المورد فقط'];
const N = (v) => (Number.isFinite(+v) ? +v : 0);
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const fmt = (v) => Number(v || 0).toLocaleString('en-US');

function paidOf(comp, opCode, deps) {
  if (deps && typeof deps.paidFor === 'function') return deps.paidFor(comp, opCode);
  return require('./paygate').paidFor(comp, opCode);
}

function compOf(deps) {
  if (deps && deps.comp) return deps.comp;
  return require('./compute').computeAll();
}

// بيرجّع { ok, cap, pctCap, paid, price, why, message }
function check(input, deps, u) {
  const i = input || {};
  const amount = r2(i.amount);
  const side = String(i.side || '').trim();
  const opCode = String(i.operation || '').trim();
  const out = { ok: true, amount, cap: null, pctCap: null, paid: null, price: null, why: null, message: null };
  if (OUT_SIDES.indexOf(side) < 0) {
    out.why = 'NOT_A_PAYOUT';
    // قرار محمد 2026-12-22: عايز يعرف كل عهدة عدّت من غير سقف، حتى لو السبب مشروع — تتسجل في التدقيق
    try {
      const D = require('./db');
      D.audit((u && (u.name || u.username)) || 'system', 'custody_cap_exempt', 'custody', String(i.operation || '') || null,
        { side: side || null, amount: amount, reason: 'NOT_A_PAYOUT' });
    } catch (e) { /* التدقيق مش بيمنع الحفظ */ }
    return out;
  }
  if (!opCode) { out.ok = false; out.why = 'NO_OP'; out.message = 'العهدة لازم تكون مربوطة بنقلة عشان يتحسب سقفها.'; return out; }
  if (!(amount > 0)) { out.ok = false; out.why = 'NO_AMOUNT'; out.message = 'مبلغ العهدة لازم يكون أكبر من صفر.'; return out; }
  let comp;
  try { comp = compOf(deps); } catch (e) { comp = null; }
  if (!comp) { out.ok = false; out.why = 'COMPUTE_FAILED'; out.message = 'حساب النقلة وقع — سقف العهدة مش معروف، والعهدة مقفولة لحد ما الحساب يرجع.'; return out; }
  const o = comp && comp.maps && comp.maps.ops ? comp.maps.ops.get(opCode) : null;
  if (!o) { out.ok = false; out.why = 'NO_OP'; out.message = 'مش قادر أقرا النقلة ' + opCode + ' — سقف العهدة مش معروف.'; return out; }
  const price = r2(o.client_price);
  out.price = price;
  if (!(price > 0)) { out.ok = false; out.why = 'NO_PRICE'; out.message = 'سعر العميل على النقلة مش محسوب — سقف العهدة مش معروف.'; return out; }
  out.pctCap = r2(price * MAX_PCT);
  let paid = null;
  try { const p = paidOf(comp, opCode, deps); paid = r2(p && p.collected); } catch (e) { paid = null; }
  if (paid == null || !Number.isFinite(paid)) { out.ok = false; out.why = 'PAID_UNKNOWN'; out.message = 'مش قادر أحدد المتحصّل من العميل على النقلة — العهدة مقفولة.'; return out; }
  out.paid = paid;
  out.cap = Math.min(out.pctCap, paid);
  if (amount > out.cap + 0.009) {
    out.ok = false;
    out.why = out.pctCap <= paid ? 'OVER_PCT' : 'OVER_COLLECTED';
    out.message = 'العهدة ' + fmt(amount) + ' ج أكبر من السقف ' + fmt(out.cap) + ' ج — السقف هو الأقل بين ' +
      '٦٠٪ من أجرة النقلة (' + fmt(out.pctCap) + ' ج) والمتحصّل المعتمد من العميل (' + fmt(paid) + ' ج).';
    return out;
  }
  return out;
}

function assert(input, u, deps) {
  const r = check(input, deps, u);
  if (r.ok) return r;
  const e = new Error(r.message);
  e.status = 400; e.code = 'CUSTODY_CAP'; e.cap = r;
  throw e;
}

module.exports = { check, assert, MAX_PCT, OUT_SIDES, paidOf, compOf };
