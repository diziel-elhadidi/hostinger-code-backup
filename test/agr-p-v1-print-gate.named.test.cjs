'use strict';
// ============================================================================
// AGR-P-V1-PRINT-GATE — ملحق مسؤولية المزود (AGR-P-v1) مايتطبعش قبل ما يتعدّل ويعتمد
//   العيب: AGR-P-v1 كان الوحيد اللي مش في PRINT_BLOCKED — أول ما حالته تبقى approved
//   كان بيتطبع بنص «وكيل بالعمولة للنقل» (المادة ٢١٨).
//   التيست: مستند معتمد فعلًا ← طلب الطباعة من الراوت الحقيقي ← 403 مقفولة، ومفيش نص بيتطبع.
//   الأب: 1711653b^ · الإصلاح: 1711653b
// ============================================================================
const H = require('./_evharness').boot('agr-p-v1');
const CODE = 'AGR-P-V1-PRINT-GATE';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  H.ins('contract_docs', { code: 'AGR-P-V1', version: 1, kind: 'provider_addendum', title: 'ملحق مسؤولية المزود', body: 'المزود وكيل بالعمولة للنقل — المادة ٢١٨', status: 'approved', created_at: new Date().toISOString(), is_test: 0 });
  const u = H.user('agr_admin', 'admin');
  const cookie = H.sess(u);

  const r = await H.call('GET', '/api/contract-docs/AGR-P-V1/print', { cookie });
  ok(r.status === 403, 'طباعة الملحق المعتمد مقفولة 403', r.status + ' ' + String(r.body).slice(0, 200));
  ok(!/وكيل بالعمولة/.test(String(r.body)), 'نص «وكيل بالعمولة» ماطلعش في الرد', String(r.body).slice(0, 160));

  const other = await H.call('GET', '/api/contract-docs/AGR-P-V1', { cookie });
  ok(other.status === 200, 'قراءة المستند نفسه لسه شغالة (المعاينة مش الطباعة)', other.status + ' ' + String(other.body).slice(0, 160));

  H.done(null, { pass, fail });
})();
