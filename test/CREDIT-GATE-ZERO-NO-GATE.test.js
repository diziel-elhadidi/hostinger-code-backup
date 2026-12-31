'use strict';
// ============================================================================
// test/CREDIT-GATE-ZERO-NO-GATE.test.js
// العيب: عميل حده الائتماني صفر (أو غير مسجل) كان بيعدّي البوابة الائتمانية،
//   لأن الحد صفر كان بيتقري كـ«مفيش حد ⇒ مفيش منع».
// القاعدة (قرار محمد ٢٥ ديسمبر): الائتمان الافتراضي **صفر**، وحد صفر أو غير مسجل = **منع**
//   بكودين مختلفين (CREDIT_LIMIT_ZERO / CREDIT_LIMIT_UNSET)، والكاش/عند التسليم مابيتقفلوش بالحد.
// الفحص سلوكي: بننادي `creditGate.evaluate` نفسه على أطراف حقيقية في القاعدة.
//   node test/CREDIT-GATE-ZERO-NO-GATE.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('credit-zero');
const ok = H.ok;
const CG = require('../credit-gate');

function client(code, extra) {
  H.D.insert('parties', Object.assign({ code: code, name: 'عميل ' + code, type: 'عميل مباشر', status: 'نشط', is_test: 0 }, extra || {}), 'test');
  return code;
}
const ZERO = client('CL-ZERO', { credit_limit: 0 });
const UNSET = client('CL-UNSET', {});
const OK5K = client('CL-5K', { credit_limit: 5000 });
const DAYS = client('CL-DAYS', { credit_limit: 5000, credit_days: 30 });

// (١) حد صفر + بيع بالأجل ⇒ منع
const z = CG.evaluate(ZERO, 1000, { payTerms: 'آجل' });
ok(!!z && z.ok === false, 'حد صفر + آجل ⇒ البوابة بتمنع', JSON.stringify(z && { ok: z.ok, code: z.code }));
ok(!!z && z.code === 'CREDIT_LIMIT_ZERO', 'المنع بكود CREDIT_LIMIT_ZERO (مش صفر صامت)', z && z.code);

// (٢) حد غير مسجل + آجل ⇒ منع بكود تاني
const u = CG.evaluate(UNSET, 1000, { payTerms: 'آجل' });
ok(!!u && u.ok === false, 'حد غير مسجل + آجل ⇒ منع', JSON.stringify(u && { ok: u.ok, code: u.code }));
ok(!!u && u.code === 'CREDIT_LIMIT_UNSET', 'المنع بكود CREDIT_LIMIT_UNSET (مختلف عن الصفر)', u && u.code);

// (٣) نفس العميلين بالكاش ⇒ يعدّوا (الحد الائتماني مالوش علاقة بالكاش)
const zc = CG.evaluate(ZERO, 1000, { payTerms: 'كاش' });
ok(!!zc && zc.ok === true, 'نفس عميل الحد صفر بالكاش ⇒ يعدّي', JSON.stringify(zc && { ok: zc.ok, terms: zc.terms }));
const uc = CG.evaluate(UNSET, 1000, { payTerms: 'عند التسليم' });
ok(!!uc && uc.ok === true, 'عميل بلا حد «عند التسليم» ⇒ يعدّي', JSON.stringify(uc && { ok: uc.ok }));

// (٤) حد موجب: تحت الحد يعدّي، فوقه يمنع
const inLimit = CG.evaluate(OK5K, 3000, { payTerms: 'آجل' });
ok(!!inLimit && inLimit.ok === true && inLimit.over === false, 'تحت الحد ⇒ يعدّي', JSON.stringify(inLimit && { ok: inLimit.ok, over: inLimit.over }));
const overLimit = CG.evaluate(OK5K, 9000, { payTerms: 'آجل' });
ok(!!overLimit && overLimit.over === true, 'فوق الحد ⇒ over=true', JSON.stringify(overLimit && { over: overLimit.over, after: overLimit.after, limit: overLimit.limit }));
// الحكم النهائي بيتاخد في check() (اللي بيقرا وضع البوابة والموافقات)، مش في evaluate.
ok(CG.mode() === 'block', 'وضع البوابة الافتراضي = block (منع فوق الحد)', CG.mode());
H.D.insert('offers', { code: 'OF-CR-OVER', client: OK5K, pay_terms: 'آجل', price: 9000, status: 'مسودة', is_test: 0 }, 'test');
const chkOver = CG.check('OF-CR-OVER');
ok(!!chkOver && chkOver.ok === false, 'عرض فوق حد العميل ⇒ البوابة بتمنعه في check()', JSON.stringify(chkOver && { ok: chkOver.ok, code: chkOver.code, over: chkOver.over }));
H.D.insert('offers', { code: 'OF-CR-ZERO', client: ZERO, pay_terms: 'آجل', price: 1000, status: 'مسودة', is_test: 0 }, 'test');
const chkZero = CG.check('OF-CR-ZERO');
ok(!!chkZero && chkZero.ok === false, 'عرض لعميل حده صفر ⇒ ممنوع في check() كمان', JSON.stringify(chkZero && { ok: chkZero.ok, code: chkZero.code }));
const chkNF = CG.check('OF-NOT-EXIST');
ok(!!chkNF && chkNF.ok === false && chkNF.code === 'OFFER_NOT_FOUND', 'عرض غير موجود ⇒ مرفوض (فشل مغلق) مش مفتوح', chkNF && chkNF.code);

// (٥) آجل بأيام متفق عليها وحد موجب ⇒ معلومة مش منع
const info = CG.evaluate(DAYS, 3000, { payTerms: 'آجل' });
ok(!!info && info.ok === true && info.info === true && info.warn === false, 'آجل متفق عليه بأيام ⇒ معلومة (مش تحذير ولا منع)', JSON.stringify(info && { ok: info.ok, info: info.info, warn: info.warn }));

// (٦) عميل مش موجود ⇒ مش «مفيش حد يعدّي»، ده كود مستقل
const nf = CG.evaluate('CL-NOT-EXIST', 1000, { payTerms: 'آجل' });
ok(nf === null || nf.ok === false, 'عميل غير موجود مايعدّيش البوابة بصمت', JSON.stringify(nf));

H.done();
