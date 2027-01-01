'use strict';
// ============================================================================
// vatswitch.js — قاعدة تغيير سويتش الضريبة على البوليصة/الطلب.
// بند VAT-PER-BOL-QUESTION · قرار محمد ٢٥ ديسمبر ٢٠٢٦: «طيب مانقدر نفتحه ونلغيه على أي طلب».
//   ١) السويتش على الطلب نفسه (operations.c_vat: نعم / لا / فاضي = افتراضي الإعداد العام).
//   ٢) البوليصة المقفولة ماليًا: السويتش مايتغيّرش.
//   ٣) أي تغيير يتسجل: مين غيّره · امتى · قبل · بعد.
// ============================================================================
function checkChange(x) {
  const o = x || {};
  const existing = o.existing || null;
  const from = existing ? String(existing.c_vat == null ? '' : existing.c_vat) : '';
  const to = String(o.to == null ? '' : o.to);
  const by = (o.user && (o.user.name || o.user.username)) || o.by || 'system';
  const at = o.at || new Date().toISOString();
  if (to === from) return { ok: true, changed: false, from, to };
  if (!['', 'نعم', 'لا'].includes(to)) {
    return { ok: false, code: 'VAT_SWITCH_BAD_VALUE', msg: 'سويتش الضريبة يجب أن يكون «نعم» أو «لا» — القيمة «' + to + '» مش معروفة.' };
  }
  if (existing && String(existing.status || '') === 'مقفلة مالياً') {
    return { ok: false, code: 'VAT_SWITCH_LOCKED', msg: 'النقلة مقفولة ماليًا — سويتش الضريبة مايتغيّرش بعد القفل المالي. ارجع القفل بسبب موثّق الأول، وبعدها غيّره.' };
  }
  return { ok: true, changed: true, from, to, on: to === 'نعم', record: { from, to, on: to === 'نعم', by, at, status: existing ? (existing.status || null) : null } };
}
module.exports = { checkChange };
