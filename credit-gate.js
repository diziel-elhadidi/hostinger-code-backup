'use strict';
// credit-gate.js (2026-12-10) — فحص حد الائتمان قبل قبول طلب (البند ٣)
// قيمة الطلب = سعر الشاحنة الواحدة (من offer-cost.pricePerTruck) × عدد الشاحنات — بيغطي التسعير بالطن والمقطوع
const D = require('./db');
const K = require('./compute');
let OC = null; try { OC = require('./offer-cost'); } catch (e) { OC = null; }   // اختياري: لو الملف مش موجود، التقدير بيرجع لسعر العرض
const KA = require('./keyaccounts');   // WP-34: الضمانات المسجلة على العميل بتوسّع السقف (مصدر واحد في keyaccounts.guaranteeOf)
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
// قرار محمد 2026-12-16: حد الائتمان صفر = ممنوع البيع بالأجل. الحد بيترفع بعد التوثيق والتقييم.
// الكاش/الدفع عند التسليم مش بيع بالأجل فمش بيتقفل بالسقف (نفس قاعدة invoices.js EX-105).
const CASH_TERMS = ['immediate', 'on_delivery', 'advance', 'cash', 'فوري', 'كاش', 'نقدي', 'عند التسليم', 'دفع عند التسليم', 'بعد التفريغ'];
function termsClass(v) { const s = String(v == null ? '' : v).trim(); if (!s) return 'unknown'; return CASH_TERMS.includes(s) ? 'cash' : 'credit'; }
const r2 = (v) => Math.round(v * 100) / 100;

function check(offerCode) {
  const f = D.db.prepare('SELECT code,client,price,tons,trucks_needed,currency FROM offers WHERE code=?').get(offerCode);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — مش قايمة ولا عدّاد
  if (!f) return { ok: false, why: 'offer_not_found' };
  let R;
  try { const c = K.computeAll(); R = c.R || c; } catch (e) { return { ok: false, why: 'compute_failed', msg: e.message }; }
  const p = (R.parties || []).find((x) => x.code === f.client);
  if (!p) return { ok: false, why: 'client_not_found', client: f.client };
  const limit = N(p.credit_limit);
  const guar = KA.guaranteeOf(p);   // WP-34: ضمان ساري = تغطية فوق الحد
  const ceiling = limit + N(guar.amount);
  const open = r2(N(p.balance) + N(p.open_wo_value));
  const trucks = N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1;
  let perTruck = null;
  if (OC) { try { perTruck = OC.estimate(f.code).price; } catch (e) {} }
  if (perTruck == null) perTruck = N(f.price);
  const order = r2(perTruck * trucks);
  const after = r2(open + order);
  const over = ceiling > 0 && after > ceiling;
  return {
    ok: true, client: f.client, client_name: p.name || f.client, limit, open, order, after, over,
    guarantee: guar, ceiling,
    ratio: ceiling > 0 ? Math.round(after / ceiling * 100) / 100 : null,
    per_truck_price: perTruck, trucks, status: p.credit_status || null
  };
}

// ---- حساب قيمة الالتزام من صف عرض (جديد أو موجود) بنفس قواعد pricePerTruck ----
function orderValue(o) {
  if (!o) return 0;
  const p = N(o.price), up = N(o.unit_price), tons = N(o.tons), trucks = N(o.trucks_needed) > 0 ? N(o.trucks_needed) : 1;
  let per = p;
  if (up > 0 && String(o.unit || '').trim() === 'طن' && tons > 0) per = r2(up * (tons / trucks));
  return r2(N(per) * trucks);
}
// قيمة نقلة: نولون العميل لو موجود، وإلا سعر شاحنة العرض
function tripValue(op, offerRow) {
  const c = N(op && (op.c_rate || op.client_price));
  const v = c > 0 ? c : (offerRow ? r2(N(offerRow.price) * (N(offerRow.trucks_needed) > 0 ? N(offerRow.trucks_needed) : 1)) : 0);
  let wq = 0;
  try { const cc = K.computeAll(); const R = cc.R || cc; const fo = (R.offers || []).find((x) => x.code === (offerRow && offerRow.code)); if (fo) wq = N(fo.wo_quote); } catch (e) {}
  return r2(Math.max(0, v - wq));   // العرض المقبول محسوب أصلاً في open_wo_value — منحسبش قيمته مرتين
}
// تقييم عام: بيرجّع الأرقام والرسالة، ومش بيرمي
function evaluate(clientCode, value, opts) {
  let R;
  try { const c = K.computeAll(); R = c.R || c; } catch (e) { return null; }
  const p = (R.parties || []).find((x) => x.code === clientCode);
  if (!p) return null;
  const limit = N(p.credit_limit);
  const guar = KA.guaranteeOf(p);   // WP-34: الضمان الساري بيغطي فوق حد الائتمان
  const ceiling = limit + N(guar.amount);
  const open = r2(N(p.balance) + N(p.open_wo_value));
  const order = r2(N(value));
  const after = r2(open + order);
  const terms = termsClass(opts && opts.payTerms);
  const gTxt = N(guar.amount) > 0 ? ' + ضمان ' + N(guar.amount).toLocaleString('en-US') + ' (' + guar.kind + ')' : '';
  // بيع كاش/عند التسليم: مفيش ائتمان، السقف مش بيمنعه
  if (terms === 'cash') {
    return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, ceiling, guarantee: guar, open, order, after, over: false, terms,
      msg: 'العميل ' + (p.name || clientCode) + ' بيدفع ' + String((opts && opts.payTerms) || '') + ' — لا يوجد ائتمان على هذا الطلب.', status: p.credit_status || null };
  }
  // الحد > 0: اسمح لحد الحد (+ الضمان الساري). الحد = 0 (أو مش متسجل): ممنوع أي بيع بالأجل.
  const over = ceiling > 0 ? after > ceiling : order > 0;
  const msg = ceiling > 0
    ? 'العميل ' + (p.name || clientCode) + ' بعده سيصبح هذا الالتزام عليه ' + after.toLocaleString('en-US') + ' على سقف ' + ceiling.toLocaleString('en-US') + ' (حد ائتمان ' + limit.toLocaleString('en-US') + gTxt + ') (×' + (Math.round(after / ceiling * 100) / 100) + ').'
    : 'حد ائتمان العميل ' + (p.name || clientCode) + ' صفر — البيع بالأجل ممنوع. وثّق بياناته وقيّمه وارفع حده الأول، أو خلّي الدفع كاش/عند التسليم.';
  return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, ceiling, guarantee: guar, open, order, after, over, msg, terms, status: p.credit_status || null };
}

// وضع البوابة: block (افتراضي) بيوقف العملية، warn بيسجل تنبيه بس ويسيب العملية تعدي، off بيقفلها
function mode() { const m = String(process.env.CREDIT_GATE_MODE || 'block').trim().toLowerCase(); return (m === 'warn' || m === 'off') ? m : 'block'; }
module.exports = { check, orderValue, tripValue, evaluate, mode };
