'use strict';
// ============================================================================
// TRUCK-TYPE-MAP-MATCHES-PRICING — كل نوع في الشاشة له مسار تسعير واحد
//
// السؤال: الشاشة بتبعت نوع العربية، والتسعير بيدوّر على كود. لو في نوع في القايمة
// التسعير مايعرفوش، العميل بيشوف نوع في القايمة وسعره بيطلع صفر أو مرفوض — وبيسكت.
//
// المثبت هنا (لكل نوع في typecode.LABELS — الـ١٩):
//   (١) العربي بيرجع لنفس الكود (round-trip) — القيمة المخزّنة عربي.
//   (٢) الكود له حمولة معروفة، أو هو في قايمة «غير مسعّر» الصريحة.
//   (٣) أي نوع غلط (نص مترجم · نص مخترع) ⇒ null — **مفيش ٣٠ طن fallback**.
// ============================================================================
const H = require('./_evharness').boot('trucktypemap');

(async () => {
  const D = H.D;
  const TC = require('../typecode');
  const CAP = require('../truckcap');
  const PR = require('../pricing');
  const cfg = PR.get();

  const codes = Object.keys(TC.LABELS);
  const UNPRICED = CAP.UNPRICED_CODES || [];   // مصدر واحد — مش نسخة في التيست
  const bad1 = [], bad2 = [];
  for (const code of codes) {
    const ar = TC.LABELS[code];
    if (TC.codeOf(ar) !== code) bad1.push(code + '⇒' + TC.codeOf(ar));
    const cap = CAP.capacityTon(ar);
    const prc = PR.capacityOf(cfg, ar);
    const unpriced = UNPRICED.indexOf(code) >= 0;
    if (unpriced ? (cap !== null) : !(cap > 0 && prc > 0)) bad2.push(code + ' cap=' + cap + ' pricing=' + prc);
  }
  H.ok('TRUCK-TYPE-MAP · العربي بيرجع لنفس الكود لكل ' + codes.length + ' نوع', bad1.length === 0, JSON.stringify(bad1));
  H.ok('TRUCK-TYPE-MAP · كل نوع مسعّر له حمولة، وغير المسعّر معرّف صريحًا', bad2.length === 0, JSON.stringify(bad2));

  // (٣) مفيش fallback: نص إنجليزي أو مخترع ⇒ null (الاسم الإنجليزي للعرض بس)
  H.ok('TRUCK-TYPE-MAP · النص الإنجليزي مش قيمة تسعير', CAP.capacityTon('Curtain-side trailer') === null, String(CAP.capacityTon('Curtain-side trailer')));
  H.ok('TRUCK-TYPE-MAP · نوع مخترع ⇒ null مش ٣٠ طن', CAP.capacityTon('نوع مخترع') === null, String(CAP.capacityTon('نوع مخترع')));
  H.ok('TRUCK-TYPE-MAP · نوع غير مسعّر ⇒ null مش ٣٠ طن', CAP.capacityTon('رأس') === null, String(CAP.capacityTon('رأس')));

  // (٤) والأكواد المعروفة للتسعير مطابقة لقايمة الافتراضي في meta
  const M = require('../meta');
  const def = (M.DEFAULT_LISTS || {}).truck_types || [];
  const unknownInDefault = def.filter((t) => TC.codeOf(t) === null);
  H.ok('TRUCK-TYPE-MAP · قايمة الشاشة مفيهاش نوع مجهول للتسعير', unknownInDefault.length === 0, JSON.stringify(unknownInDefault));
  H.ok('TRUCK-TYPE-MAP · والقايمة فيها كل الأكواد', def.length === codes.length, def.length + '/' + codes.length);

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
