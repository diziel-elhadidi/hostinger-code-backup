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

// قرار محمد 2026-12-22 (أمر 046 — عبر main): مفيش ائتمان عملاء في النظام.
// جداول الديون والأقساط (credit_notes · debt_plans · debt_installments · debt_invoices) مابتمنعش أي عميل،
// فقبول العرض (وبعده النقلة) مايتقفلش بسبب أقساط. الدالة بترجع مسموح من أول سطر ومن غير أي حساب.
//
// CREDIT-GATE-REMOVED-UNLOGGED (٢٥ ديسمبر ٢٠٢٦ — أمر main): «البوابة اتشالت» مايبقاش تجاوز صامت.
//   (١) مصدر واحد لتعطيل البوابة = إعداد النظام credit_gate_off. القيمة الافتراضية 'off' معناها البوابة شغالة؛
//       التعطيل تحويل صريح من شاشة الإعدادات بصلاحية (owner/admin) وبيتسجل في audit — الشاشة في server.js.
//   (٢) كل مرة البوابة بتتخطى (الفحص اتنادى والبابة مطفية) بتتكتب في audit: مين · امتى · النقلة · المبلغ · سبب التخطي،
//       بنفس شكل تجاوزات بوابات الصرف التانية — عشان أي حد يشيل البوابة يبان اسمه وسببه.
//   (٣) evaluate نفسها ما اتلمستش: منطق الحد والكاش والرصيد الدائن زي ما هو.
const GATE_FLAG = 'credit_gate_off';
const GATE_TRUE = ['on', 'true', '1', 'yes', 'نعم', 'مفعل'];
function gateOff() {
  try {
    const s = D.getSettings() || {};
    const v = String(s[GATE_FLAG] == null ? 'off' : s[GATE_FLAG]).trim().toLowerCase();
    return GATE_TRUE.includes(v);
  } catch (e) { return false; }   // قاعدة مش مقروءة = البوابة شغالة، مش مطفية بالغلط
}
// سطر تدقيق لكل تخطي — مين وامتى والنقلة والمبلغ والسبب
function skipAudit(o) {
  const x = o || {};
  try {
    D.audit(String(x.user || x.by || 'system').slice(0, 80), 'credit_gate_skip', x.operation ? 'operations' : 'parties',
      String(x.client || x.operation || ''), {
        at: new Date().toISOString(),
        operation: x.operation || null,
        client: x.client || null,
        amount: Number.isFinite(+x.amount) ? +x.amount : null,
        reason: String(x.reason || 'credit_gate_off=on من إعدادات النظام').slice(0, 300),
        source: x.source || 'credit-gate.check',
      });
  } catch (e) { /* التدقيق مايوقفش العملية */ }
}
function check(clientCode, value, opts) {
  const off = gateOff();
  if (off) { skipAudit({ user: opts && (opts.user || opts.by), client: clientCode, amount: value, operation: opts && opts.operation, reason: opts && opts.reason }); return { ok: true, over: false, limit: null, after: null, gate_off: off, skipped: off }; }
  // ٢٥ ديسمبر ٢٠٢٦: كانت ترجّع «مفيش تجاوز» دايمًا (stub قديم) — يعني البوابة مش بتشتغل على
  // مسار قبول الطلب. دلوقتي بتفوّض التقييم الحقيقي (evaluate) والبوابة مطفية بس بتتخطى بتدقيق.
  // الوسيط الأول ممكن يكون كود عرض (زي ما مسار قبول الطلب بينادي) — نجيبه ونقيّم بعميله وقيمته
  let _client = clientCode, _val = value;
  // ٢٥ ديسمبر ٢٠٢٦ (CREDIT-GATE-IS-DOC-NOT-GATE): شرط الدفع كان بيتقرا من opts بس. مسار قبول
  // الطلب بينادي check(كود العرض) من غير opts، فالطلب «عند التسليم» كان بيتعامل كأنه آجل ويتقفل
  // بسقف مش بتاعه. دلوقتي شروط الدفع بتتاخد من العرض نفسه لو مش متمرّرة.
  let _terms = opts && opts.payTerms;
  try {
    const _o = D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(clientCode || ''));
    if (_o && _o.client) { _client = _o.client; if (_val == null) _val = orderValue(_o); if (_terms == null) _terms = _o.pay_terms; }
  } catch (e) { /* مش عرض = نكمّل بالكود زي ما هو */ }
  const _opts = Object.assign({}, opts || {}, { payTerms: _terms });
  const ev = evaluate(_client, _val, _opts);
  if (!ev) return { ok: true, over: false, limit: null, after: null, gate_off: false, skipped: false };
  // نسبة التعرّض = الالتزام بعد الطلب ÷ الحد — الرقم اللي البوابة بتتكلم بيه في الرسالة،
  // وكان محسوب جوه نص الرسالة بس ومش راجع في الحكم.
  if (ev.ratio === undefined) ev.ratio = (ev.limit > 0 && ev.after != null) ? Math.round(ev.after / ev.limit * 100) / 100 : null;
  return Object.assign({ gate_off: false, skipped: false }, ev);
}
// تعطيل/تشغيل البوابة — من شاشة الإعدادات بس (الصلاحية في server.js). كل تحويل بيتسجل.
function setGateOff(on, user) {
  const before = gateOff() ? 'on' : 'off';
  const v = on ? 'on' : 'off';
  D.setSetting(GATE_FLAG, v, user);   // setSetting بيسجل setting_update لوحده
  try { D.audit(String(user || 'system'), on ? 'credit_gate_disabled' : 'credit_gate_enabled', 'settings', GATE_FLAG, { before, after: v }); } catch (e) { /* التدقيق مايوقفش الحفظ */ }
  return { ok: true, credit_gate_off: v };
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
    if (require('./statuskeys').isCanceled(o.status)) continue;
    if (o._due) continue;
    if (wq.has(o.offer)) continue;
    const v = N(o.c_rate || o.client_price); if (v > 0) s += v;
  }
  return r2(s);
}

// ---- حساب قيمة الالتزام من صف عرض (جديد أو موجود) بنفس قواعد pricePerTruck ----
function orderValue(o) {
  if (!o) return 0;
  const p = N(o.price), up = N(o.unit_price), tons = N(o.tons), trucks = N(o.trucks_needed) > 0 ? N(o.trucks_needed) : 1;
  let per = p;
  if (up > 0 && require('./statuskeys').isTonUnit(o.unit) && tons > 0) per = r2(up * (tons / trucks));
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
  let p = (R.parties || []).find((x) => x.code === clientCode);
  // ٢٥ ديسمبر ٢٠٢٦: الحد الائتماني بيتقرا من صف الطرف نفسه لو الطرف مش داخل في المحسوب
  // (الطرف اللي لسه مالوش فواتير/التزامات مش بيظهر في R.parties — فالبوابة كانت بتشوف null
  // وتعتبره «مفيش حد» وتعدّي كل حاجة). القاعدة المالية ما اتغيّرتش: نفس الحقل ونفس المقارنة.
  if (!p) {
    try {
      const r = D.db.prepare('SELECT code, name, credit_limit, credit_days, credit_status, balance FROM parties WHERE code=?').get(String(clientCode || ''));
      if (!r) return null;
      p = { code: r.code, name: r.name, credit_limit: r.credit_limit, credit_days: r.credit_days, credit_status: r.credit_status, balance: r.balance, open_wo_value: 0 };
    } catch (e) { return null; }
  }
  const limit = N(p.credit_limit);
  const open = r2(N(p.balance) + N(p.open_wo_value) + holdValue(R, clientCode));
  const order = r2(N(value));
  const after = r2(open + order);
  const terms = termsClass(opts && opts.payTerms);
  // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — عبر main): الائتمان الافتراضي صفر لكل عميل.
  // عميل ائتمانه صفر ⇒ مفيش أي حاجة: لا تحذير ولا وقف ولا سطر تدقيق (حتى لو بيدفع آجل).
  if (!(limit > 0)) return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over: false, warn: false, info: false, terms, msg: null, status: p.credit_status || null };
  // عميل آجل بأيام متفق عليها ⇒ معلومة بس (credit_info): مش تحذير ومش وقف.
  const _days = N(p.credit_days);
  if (_days > 0) return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over: after > limit, warn: false, info: true, terms, credit_days: _days,
    msg: 'العميل ' + (p.name || clientCode) + ' له آجل متفق عليه ' + _days + ' يوم — الالتزام الحالي ' + after.toLocaleString('en-US') + ' على حد ' + limit.toLocaleString('en-US') + '.', status: p.credit_status || null };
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
  // warn في أول التزام على العميل (مفيش التزام سابق) — ومبيتوقفش أبدًا في وضع warn.
  const first = r2(open) === 0;
  return { ok: true, client: clientCode, client_name: p.name || clientCode, limit, open, order, after, over, warn: first, info: false, first, msg, terms, status: p.credit_status || null };
}

// وضع البوابة: block (افتراضي — قرار محمد ٢٥ ديسمبر ٢٠٢٦ ٥:١٢ م «منع فوق الحد») يوقف العملية،
// warn يسجل تنبيهًا فقط ويترك العملية تمر، off يقفل البوابة. القيمة الغلط = الافتراضي (منع).
function mode() { const m = String(process.env.CREDIT_GATE_MODE || 'block').trim().toLowerCase(); return (m === 'block' || m === 'warn' || m === 'off') ? m : 'block'; }
module.exports = { check, orderValue, tripValue, evaluate, mode, termsClass, prepaidOf, prepaidOn, gateOff, setGateOff, skipAudit, GATE_FLAG };
