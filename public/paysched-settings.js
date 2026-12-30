'use strict';
// ============================================================================
// public/paysched-settings.js — شاشة جدول السداد (PAY_SCHED-SETTINGS-SCREEN · صف ٢٤٤٠)
//   قبل كده مفيش أي شاشة بتبعت pay_sched، فكل إصلاحات حفظ الإعدادات كانت بلا مستخدم.
//   المنطق هنا (بناء الطلب + التحقق) مكتوب كوحدة نقية عشان يتقاس بتيست، والصفحة بتستخدمه.
// ============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;   // تيست Node
  else root.PaySchedSettings = api;                                        // المتصفح
})(typeof self !== 'undefined' ? self : this, function () {
  const KEYS = ['deposit', 'after_load', 'before_unload'];
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : NaN; };

  // بيتحقق من المدخلات: كلها أرقام ٠..١٠٠ ومجموعها ١٠٠ بالظبط — وإلا بيرجع رسالة بالعربي
  function validate(vals) {
    const v = vals || {}, out = {};
    for (const k of KEYS) {
      const n = num(v[k]);
      if (!Number.isFinite(n)) return { ok: false, error: 'اكتب رقم في خانة ' + k };
      if (n < 0 || n > 100) return { ok: false, error: 'النسبة في ' + k + ' لازم تكون من ٠ لـ ١٠٠' };
      out[k] = n;
    }
    const sum = out.deposit + out.after_load + out.before_unload;
    if (Math.abs(sum - 100) > 1e-9) return { ok: false, error: 'المجموع يجب أن يساوي ١٠٠٪ — الآن ' + sum + '٪' };
    return { ok: true, value: out };
  }

  // جسم PUT /api/settings اللي الشاشة بتبعته
  function buildBody(vals, accountPassword) {
    const v = validate(vals);
    if (!v.ok) throw Object.assign(new Error(v.error), { code: 'PAY_SCHED_INVALID' });
    const body = { pay_sched: v.value };
    if (accountPassword) body.account_password = String(accountPassword);
    return body;
  }

  return { KEYS, validate, buildBody, num };
});
