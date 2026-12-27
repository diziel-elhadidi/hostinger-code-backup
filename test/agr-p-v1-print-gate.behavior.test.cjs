'use strict';
// ============================================================================
// AGR-P-V1-PRINT-GATE — مسودة «وكيل بالعمولة» (AGR-P-V1) ما تتطبعش
//   قرار محمد ٢٢ ديسمبر: AGR-P-V1 كان الوحيد اللي مش مقفول — بيتطبع بنص
//   «وكيل بالعمولة» أول ما حالته تبقى approved. القفل في contractdocs.js:214.
//   الإصلاح: 1711653b · الأب: 1711653b^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('agrp-');
const C = require('../contractdocs');
let pass = 0, fail = 0;
const CODE = 'AGR-P-V1-PRINT-GATE';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
const call = async (code) => {
  let out = null;
  try {
    await C.route({ req: {}, res: {}, p: ['contract-docs', code, 'print'], method: 'GET', u: { username: 'qa-adm', role: 'admin' }, send: (r, st, b) => { out = { st, b }; return true; }, readBody: async () => ({}), bad: () => { }, forbid: () => { }, nf: () => { } });
    return { ok: true, body: out && out.b };
  } catch (e) { return { ok: false, status: e.status || e.statusCode, msg: e.message }; }
};
(async () => {
  try {
    const r = await call('AGR-P-V1');
    ok('طباعة AGR-P-V1 مرفوضة بـ403', r.ok === false && r.status === 403, r);
    ok('والرفض بيقول إنه مسودة والطباعة مقفولة', /مسودة/.test(r.msg || '') && /الطباعة مقفولة/.test(r.msg || ''), r.msg);
    // القفل محصور في المستند: باقي المستندات مابتترفضش بالقفل ده
    const other = await call('AGR-C-V3.1');
    const blockedSame = other.ok === false && /مسودة — الطباعة مقفولة/.test(other.msg || '');
    ok('مستند تاني مش بيتقفل بالقفل ده', !blockedSame, other);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
