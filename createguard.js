'use strict';
// createguard.js — حارس واحد لكل مسار بيعمل طلب (٢٥ ديسمبر ٢٠٢٦).
// السبب: الحارس كان على مسارين بس (server.js)، و٩ مسارات بتعمل صف في offers من غير أي فحص
// (SERVICE-STOP-NOT-ON-ALL-CREATION-PATHS). القرار: دالة واحدة، fail-closed في الاتنين.
//
//   guard(partyCode, u, input, { value, payTerms, where })
//   (٠) مفيش طرف            ⇒ تخطي البوابتين + تدقيق credit_gate_no_party
//   (١) إيقاف الخدمة        ⇒ collect.guardOrThrow (block=400 · warn=تدقيق · off=مفيش فحص · فشل قراءة=409)
//   (٢) بوابة الائتمان      ⇒ credit-gate.evaluate + collect.creditMode
//       قيمة = صفر          ⇒ تخطي بوابة الحد + تدقيق credit_gate_no_value
//       ائتمان صفر          ⇒ مفيش بوابة (evaluate بترجّع مسموح)
//       فشل الحساب          ⇒ 409 في وضع block (fail-closed)
//       فوق الحد            ⇒ warn: تدقيق · block: 400 إلا باستثناء مدير بسبب مكتوب
// مفيش try صامت: أي فشل بيتسجل في audit وبيرمي، مش بيعدّي.

function httpErr(status, message, code) {
  const e = new Error(message);
  e.status = status;
  e.code = code || 'CREATE_GUARD';
  return e;
}
function audit(user, action, code, detail) {
  try { require('./db').audit(user || 'system', action, 'offers', String(code || ''), detail || {}); } catch (e) { /* التدقيق مايوقفش العملية */ }
}

function guard(partyCode, u, input, opts) {
  const o = opts || {};
  const code = String(partyCode == null ? '' : partyCode).trim();
  const who = (u && (u.username || u.name)) || 'system';
  const where = String(o.where || 'create');
  const value = o.value == null || o.value === '' ? 0 : Number(o.value);
  // ٢٥ ديسمبر ١١:٣٦م (مراجعة كلود + أمر محمد): شرط الدفع بيتقرا من الطلب نفسه.
  // قبل كده البوابة كانت بتعدّي الكاش بس لو payTerms جاي كبارامتر من المنادي، ومفيش مسار من الـ٩ بيبعته
  // ⇒ عميل حده صفر وبيدفع كاش كان بيترفض. المصدر: جسم الطلب (pay_terms أو payTerms).
  const payTerms = (() => {
    const fromOpt = o.payTerms != null && String(o.payTerms).trim() !== '' ? String(o.payTerms) : null;
    if (fromOpt) return fromOpt;
    // ٢٦ ديسمبر ٢٠٢٦ (مراجعة كلود — بند ١): حساب البوابة (العميل) **مايحددش** شرط الدفع.
    // قبل كده الشرط كان بيتقرا من جسم الطلب، فعميل حده صفر كان بيكتب «كاش» فيعدّي البوابة.
    // شروط العميل بقت من الشركة (opts.payTerms المحسوبة على السيرفر) — والجسم مالوش صوت هنا.
    if (u && String(u.role) === 'portal') return null;
    if (!input || typeof input !== 'object') return null;
    const raw = input.pay_terms != null && String(input.pay_terms).trim() !== '' ? input.pay_terms
      : (input.payTerms != null && String(input.payTerms).trim() !== '' ? input.payTerms : null);
    return raw == null ? null : String(raw);
  })();

  // (٠) مفيش طرف على المستند: مفيش بوابة تقيّمه. تخطي معلن، مش فتح صامت.
  if (!code) {
    audit(who, 'credit_gate_no_party', '', { where, value, note: 'طلب بلا طرف — مفيش بوابة تقيّمه' });
    return { ok: true, skipped: 'no_party' };
  }

  // (١) إيقاف الخدمة للمتأخرين — بياخد كوده معاه (٤٠٩ عند فشل القراءة، ٤٠٠ عند المنع).
  require('./collect').guardOrThrow(code, u, input || {});

  // (٢) بوابة الائتمان
  const CG = require('./credit-gate');
  const mode = (() => { try { return require('./collect').creditMode(); } catch (e) { return 'block'; } })();

  // طلب بلا سعر (طلب تسعير/مناقصة/خطة): بوابة الحد مالهاش قيمة تتقيّمها.
  // إيقاف الخدمة فوق اتنفّذ خلاص — ده اللي بيحمي من المتأخر.
  if (!(value > 0)) {
    audit(who, 'credit_gate_no_value', code, { where, mode, note: 'طلب بلا سعر — بوابة الحد اتخطت' });
    return { ok: true, skipped: 'no_value', mode };
  }

  let ev = null;
  try { ev = CG.evaluate(code, value, { payTerms }); } catch (e) { ev = null; }
  if (!ev) {
    if (mode === 'off') return { ok: true, skipped: 'off' };
    audit(who, 'credit_gate_error', code, { where, value, mode, pay_terms: payTerms });
    throw httpErr(409, 'تعذر حساب حد الائتمان للعميل ' + code + ' — الطلب متوقف. راجع بيانات العميل (الحد/الرصيد).', 'CREDIT_GATE_UNREADABLE');
  }
  if (!ev.over) return { ok: true, over: false, limit: ev.limit, after: ev.after, mode };
  // CREDIT-LIMIT-NOT-ON-PORTAL-PATH (قرار محمد ٢٨ ديسمبر ٢٠٢٦، 282564908 · القاعدة ٥):
  // حد صفر (أو غير مسجل) ⇒ الطلب بيتحوّل عربون مش بيترفض. التحويل نفسه على db.insert('offers')
  // (creditpolicy.applyZeroLimitDeposit) عشان كل المسارات تعدّي من نفس النقطة. هنا بس بنعدّي ونسجّل.
  if (String(ev.code || '') === 'CREDIT_LIMIT_ZERO' || String(ev.code || '') === 'CREDIT_LIMIT_UNSET') {
    audit(who, 'credit_zero_auto_deposit', code, { where, value, limit: ev.limit, mode, pay_terms: payTerms, code: ev.code });
    return { ok: true, mustDeposit: true, zero_limit: true, limit: ev.limit, after: ev.after, mode, code: ev.code };
  }
  if (mode === 'off') return { ok: true, over: true, skipped: 'off', limit: ev.limit, after: ev.after };
  if (mode === 'warn') {
    audit(who, 'credit_warn', code, { where, value, mode, pay_terms: payTerms, limit: ev.limit, after: ev.after, why: String(ev.msg || '').slice(0, 300) });
    return { ok: true, over: true, warn: true, limit: ev.limit, after: ev.after, mode };
  }
  // block: استثناء المدير بسبب مكتوب (نص في credit_override، أو true + credit_override_reason)
  const ov = input ? input.credit_override : '';
  const reason = String((ov === true ? (input.credit_override_reason || '') : (ov || '')) || '').trim();
  const minLen = ov === true ? 3 : 5;
  let boss = false;
  // قرار محمد ٢٨ ديسمبر ٢٠٢٦ (282564908 · القاعدة ٤): «التجاوز يتوقف ويطلب موافقة محمد بالاسم».
  // قبل كده كان أي moneyBoss (مدير أو محاسب له قيادة) يقدر يعدّي بسبب مكتوب — اتقفل على حساب محمد (admin) بس.
  try { boss = require('./creditpolicy').canSetLimit(u); } catch (e) { boss = false; }
  if (boss && reason.length >= minLen) {
    audit(who, 'credit_override', code, { where, value, limit: ev.limit, after: ev.after, reason: reason.slice(0, 300) });
    return { ok: true, over: true, override: true, limit: ev.limit, after: ev.after, mode };
  }
  audit(who, 'credit_block', code, { where, value, mode, pay_terms: payTerms, limit: ev.limit, after: ev.after, why: String(ev.msg || '').slice(0, 300) });
  audit(who, 'credit_approval_needed', code, { where, value, limit: ev.limit, after: ev.after, approver: 'محمد (حساب مدير النظام)' });
  // ٢٥ ديسمبر ١١:٣٠م (مراجعة كلود): منع الائتمان = ٤٠٩ مش ٤٠٠ — العميل مش غلطان في الطلب، البوابة قافلة.
  throw httpErr(409, 'الحد الائتماني: العميل ' + code + ' — ' + String(ev.msg || '') + ' — التجاوز موقوف ومحتاج موافقة محمد (حساب مدير النظام)' + (boss ? ' أو سببًا مكتوبًا في (credit_override).' : '.'), 'CREDIT_LIMIT');
}

module.exports = { guard, httpErr };
