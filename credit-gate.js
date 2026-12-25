'use strict';
// credit-gate.js (2026-12-10) — فحص حد الائتمان قبل قبول طلب (البند ٣)
// قيمة الطلب = سعر الشاحنة الواحدة (من offer-cost.pricePerTruck) × عدد الشاحنات — بيغطي التسعير بالطن والمقطوع
const D = require('./db');
const K = require('./compute');
let OC = null; try { OC = require('./offer-cost'); } catch (e) { OC = null; }   // اختياري: لو الملف غير موجود، التقدير يرجع لسعر العرض
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
// قرار محمد 2026-12-16: حد الائتمان صفر = ممنوع البيع بالأجل. الحد بيترفع بعد التوثيق والتقييم.
// الكاش/الدفع عند التسليم ليس بيعًا بالأجل فلا يُقفل بالسقف (نفس قاعدة invoices.js EX-105).
const CASH_TERMS = ['immediate', 'on_delivery', 'advance', 'cash', 'فوري', 'كاش', 'نقدي', 'عند التسليم', 'دفع عند التسليم', 'بعد التفريغ'];
function termsClass(v) { const s = String(v == null ? '' : v).trim(); if (!s) return 'unknown'; return CASH_TERMS.includes(s) ? 'cash' : 'credit'; }
const r2 = (v) => Math.round(v * 100) / 100;

// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — بيلغي أمر ٠٤٦ في النقطة دي): البوابة **شغالة** على قبول العرض (والفاتورة كمان).
//   الحد صفر ⇒ الآجل مرفوض والكاش بيعدي · فوق الحد ⇒ منع · داخل الحد ⇒ عدّي.
//   (٠٤٦ كان «مفيش ائتمان عملاء… قبول العرض مايتقفلش بسبب أقساط» — محمد لغاه هنا بنص «قرار ٨:٢٩ أحدث»).
//   evaluate() هو الحساب الوحيد؛ الدالة دي بس بتوصّله بالعرض وبتقول ممنوع ولا لأ حسب وضع البوابة.
//   mode() = block افتراضيًا؛ warn بيسجّل ويعدّي؛ off بيطفي البوابة (للتشغيل التدريجي).
function check(offerCode) {
  let o = null;
  try { o = D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(offerCode || '')); }
  catch (e) { return { ok: false, blocked: false, over: false, code: 'CREDIT_GATE_UNAVAILABLE', message: 'قراءة العرض فشلت فمش قادرين نحسب حد الائتمان: ' + String((e && e.message) || e).slice(0, 160) }; }
  if (!o) return { ok: false, blocked: false, over: false, code: 'OFFER_NOT_FOUND', message: 'العرض ' + String(offerCode || '') + ' غير موجود' };
  const ev = evaluate(o.client, orderValue(o), { payTerms: o.pay_terms });
  if (!ev) return { ok: false, blocked: false, over: false, code: 'CREDIT_UNKNOWN_CLIENT', client: o.client, message: 'العميل ' + String(o.client || '') + ' مش موجود في الحسابات — مش قادرين نحسب حده' };
  const md = mode(), over = !!ev.over, blocked = over && md === 'block';
  return Object.assign({}, ev, { ok: !blocked, blocked, over, mode: md,
    code: blocked ? 'CREDIT_OVER_LIMIT' : over ? 'CREDIT_OVER_WARN' : 'OK' });
}

// قرار main ٢٢ ديسمبر ٢٠٢٦: الالتزام الائتماني بيعدّ كل النقلات غير الملغاة، معتمدة أو لأ.
// السبب: compute.js:408 بيصفّر cinv/sinv لحد الموافقة الإدارية، فالنقلة اللي اتلتزم بيها فعلًا
// مش بتظهر في balance — وسقف ائتمان مش بيعدّ الالتزام = سقف مش موجود.
// مش بنعدّ العرض اللي ليه wo_quote لأنه أصلا محسوب في open_wo_value.
function holdValue(R, clientCode) {
  let s = 0;
  const wq = new Set();
  for (const f of (R.offers || [])) if (N(f.wo_quote) > 0) wq.add(f.code);
  for (const o of (R.operations || [])) {
    if (String(o.client || '') !== String(clientCode)) continue;
    if (String(o.status || '') === 'ملغاة') continue;
    if (o._due) continue;
    if (wq.has(o.offer)) continue;
    const v = N(o.c_rate || o.client_price); if (v > 0) s += v;
  }
  return r2(s);
}

// ---- حساب قيمة الالتزام من صف عرض (جديد أو موجود) بنفس قواعد pricePerTruck ----
function orderValue(o) {
  if (!o) return 0;
  let p = N(o.price), up = N(o.unit_price), tons = N(o.tons), trucks = N(o.trucks_needed) > 0 ? N(o.trucks_needed) : 1;
  // ٢٥ ديسمبر ٢٠٢٦: عرض من غير price (سعره في c_rate/client_price زي صفوف كتير) كان بيتحسب **صفر**،
  // فالبوابة كانت تشوف الطلب بقيمة ٠ وتعدّيه. القيمة دلوقتي من price، وإلا c_rate/client_price.
  if (!(p > 0)) p = N(o.c_rate != null ? o.c_rate : o.client_price);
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
// الإعداد credit_balance_from_receipts: off افتراضي — الرصيد الدائن من الإيصالات قاعدة جديدة،
// ومش بتشتغل غير لما محمد يوافق عليها (2026-12-23).
function prepaidOn() {
  try {
    const D = require('./db'); const s = D.getSettings() || {};
    const v = String(s.credit_balance_from_receipts == null ? 'off' : s.credit_balance_from_receipts).trim().toLowerCase();
    return v === 'on' || v === 'true' || v === '1' || v === 'yes';
  } catch (e) { return false; }
}

// إجمالي الدفعات المقدمة المعتمدة (إيصالات بلا نقلة) — قراءة فقط من payment_receipts
function prepaidOf(clientCode) {
  try {
    const D = require('./db');
    const r = D.db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payment_receipts WHERE client_id=? AND status='approved' AND (operation IS NULL OR operation='')").get(String(clientCode || ''));
    return r ? Number(r.s) || 0 : 0;
  } catch (e) { return 0; }
}

// تقييم عام: بيرجّع الأرقام والرسالة، ومش بيرمي
function evaluate(clientCode, value, opts) {
  let R;
  try { const c = K.computeAll(); R = c.R || c; } catch (e) { return null; }
  const p = (R.parties || []).find((x) => x.code === clientCode);
  if (!p) return null;
  const limit = N(p.credit_limit);
  const open = r2(N(p.balance) + N(p.open_wo_value) + holdValue(R, clientCode));
  const order = r2(N(value));
  const after = r2(open + order);
  const terms = termsClass(opts && opts.payTerms);
  // بيع كاش/عند التسليم: لا ائتمان، والسقف لا يمنعه
  if (terms === 'cash') {
    return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over: false, terms,
      msg: 'العميل ' + (p.name || clientCode) + ' بيدفع ' + String((opts && opts.payTerms) || '') + ' — لا يوجد ائتمان على هذا الطلب.', status: p.credit_status || null };
  }
  // الحد > 0: اسمح حتى الحد. الحد = 0 (أو غير مسجل): ممنوع أي بيع بالأجل،
  // إلا اللي مغطّى برصيد دائن فعلي (دفعة مقدمة معتمدة) — الفلوس اللي دفعها العميل مش ائتمان.
  // الدفعة المقدمة: إيصالات دفع معتمدة **غير مرتبطة بنقلة** = فلوس عندنا للعميل.
  // الإيصال المرتبط بنقلة بيقلّل مستحق النقلة نفسها (مش رصيد دائن)، فمفيش ازدواج.
  // 2026-12-23 (قرار محمد 231598169): الرصيد الدائن **ممنوع على الأفراد نهائيًا**.
  // الفحص على نوع الطرف (type/tax_class) مش على نص حر: «فرد» ⇒ مفيش رصيد دائن مهما كان الإعداد.
  const indiv = String(p.type || '').includes('فرد') || String(p.tax_class || '').trim() === 'فرد';
  const credit = r2(Math.max(0, (prepaidOn() && !indiv) ? prepaidOf(clientCode) : 0));
  const over = limit > 0 ? after > limit : (order - credit) > 0.009;
  if (indiv && prepaidOn() && prepaidOf(clientCode) > 0 && limit <= 0) {
    return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over: true, terms, credit: 0,
      msg: 'العميل ' + (p.name || clientCode) + ' فرد — رصيد دائن مش متاح للأفراد. الدفع قبل النقلة، والإيصال بيتخصم من مستحق النقلة اللي دفع عشانها بس.', status: p.credit_status || null };
  }
  if (limit <= 0 && !over) return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over, terms, credit, msg: 'العميل ' + (p.name || clientCode) + ' دافع مقدّم ' + credit.toLocaleString('en-US') + ' — الطلب مغطّى بالرصيد الدائن.', status: p.credit_status || null };
  const msg = limit > 0
    ? 'العميل ' + (p.name || clientCode) + ' بعده سيصبح هذا الالتزام عليه ' + after.toLocaleString('en-US') + ' على حد ائتمان ' + limit.toLocaleString('en-US') + ' (×' + (Math.round(after / limit * 100) / 100) + ').'
    : 'حد ائتمان العميل ' + (p.name || clientCode) + ' صفر — البيع بالأجل ممنوع. وثّق بياناته وقيّمه وارفع حده الأول، أو خلّي الدفع كاش/عند التسليم.';
  return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over, msg, terms, status: p.credit_status || null };
}

// وضع البوابة: block (افتراضي) يوقف العملية، warn يسجل تنبيهًا فقط ويترك العملية تمر، off يقفلها
function mode() { const m = String(process.env.CREDIT_GATE_MODE || 'block').trim().toLowerCase(); return (m === 'warn' || m === 'off') ? m : 'block'; }
module.exports = { check, orderValue, tripValue, evaluate, mode, termsClass, prepaidOf, prepaidOn };
