'use strict';
// credit-gate.js (2026-12-10) — فحص حد الائتمان قبل قبول طلب (البند ٣)
// قيمة الطلب = سعر الشاحنة الواحدة (من offer-cost.pricePerTruck) × عدد الشاحنات — بيغطي التسعير بالطن والمقطوع
const D = require('./db');
const K = require('./compute');
let OC = null; try { OC = require('./offer-cost'); } catch (e) { OC = null; }   // اختياري: لو الملف مش موجود، التقدير بيرجع لسعر العرض
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(v * 100) / 100;

function check(offerCode) {
  const f = D.db.prepare('SELECT * FROM offers WHERE code=?').get(offerCode);
  if (!f) return { ok: false, why: 'offer_not_found' };
  let R;
  try { const c = K.computeAll(); R = c.R || c; } catch (e) { return { ok: false, why: 'compute_failed', msg: e.message }; }
  const p = (R.parties || []).find((x) => x.code === f.client);
  if (!p) return { ok: false, why: 'client_not_found', client: f.client };
  const limit = N(p.credit_limit);
  const open = r2(N(p.balance) + N(p.open_wo_value));
  const trucks = N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1;
  let perTruck = null;
  if (OC) { try { perTruck = OC.estimate(f.code).price; } catch (e) {} }
  if (perTruck == null) perTruck = N(f.price);
  const order = r2(perTruck * trucks);
  const after = r2(open + order);
  const onCredit = String(f.pay_terms || '') === 'credit' || (!f.pay_terms && N(p.credit_days) > 0);
  const over = limit > 0 ? after > limit : onCredit && after > 0;
  return {
    ok: true, client: f.client, client_name: p.name || f.client, limit, open, order, after, over,
    ratio: limit > 0 ? Math.round(after / limit * 100) / 100 : null,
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
  const open = r2(N(p.balance) + N(p.open_wo_value));
  const order = r2(N(value));
  const after = r2(open + order);
  // الحد صفر = مفيش آجل: بيترفض اللي على الحساب بس (آجل، أو عميل ليه أيام سماح ومحددش ميعاد دفع)
  const pt = String((opts && opts.payTerms) || '');
  const onCredit = !!opts && (pt === 'credit' || (!pt && N(p.credit_days) > 0));
  const over = limit > 0 ? after > limit : onCredit && after > 0;
  const msg = limit <= 0 ? 'العميل ' + (p.name || clientCode) + ' حده الائتماني صفر: الآجل مش متاح. حدد الدفع مقدم أو عند التسليم، أو اعمل له تقييم ائتماني.' : 'العميل ' + (p.name || clientCode) + ' بعده الالتزام ده هيبقى عليه ' + after.toLocaleString('en-US') + ' على حد ائتمان ' + limit.toLocaleString('en-US') + ' (×' + (limit > 0 ? Math.round(after / limit * 100) / 100 : '-') + ') — المفتوح دلوقتي ' + open.toLocaleString('en-US') + ' والالتزام الجديد ' + order.toLocaleString('en-US') + '.';
  return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over, msg, status: p.credit_status || null };
}

// وضع البوابة: block (افتراضي) بيوقف العملية، warn بيسجل تنبيه بس ويسيب العملية تعدي، off بيقفلها
function mode() { const m = String(process.env.CREDIT_GATE_MODE || 'block').trim().toLowerCase(); return (m === 'warn' || m === 'off') ? m : 'block'; }
module.exports = { check, orderValue, tripValue, evaluate, mode };
