// reqstep.js — بوابة خطوة ٤ في معالج الطلب (REQ-NEW-11 · ١ يناير ٢٠٢٧)
// ============================================================================
// العيب: `stepMissing(n)` في app.js كانت بتنده `validate(1)` دايمًا — و`validate` بيفحص
//   حقول كل خطوة جوه فرع `if (n === X)`. يعني فروع ٢ و٤ ماكانوش بيشتغلوا أصلًا، وخطوة ٤
//   كانت بتعدّي **فاضية**: مفيش بوليصة، مفيش أساس سعر، مفيش رد على السعر.
// القاعدة (شغل الديزل مش رأي): خطوة ٤ مش تعدّي غير لما التلاتة موجودين:
//   ١) البوليصة (لو البوليصة الورقية مطلوبة على الطلب)  ٢) أساس السعر  ٣) رد العميل على السعر.
// الدالة هنا **قراءة حالة بس** — مفيش أي حساب فلوس ومفيش أي تغيير في القيمة المرسلة.
// ============================================================================
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzReqStep = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
  var PRICE_WORD = 'ردّك على السعر (أوافق / أقترح سعر / أطلب تسعير من الموردين)';
  function step4Missing(st) {
    st = st || {};
    var miss = [];
    if (st.papersReq && !String(st.unloadPapers || '').trim()) miss.push('البوليصة: إزاي تتسلم؟');
    if (!String(st.basis || '').trim()) miss.push('أساس السعر');
    if (!String(st.priceState || '').trim()) miss.push(PRICE_WORD);
    else if (String(st.priceState) === 'counter' && !(Number(st.counterPrice) > 0)) miss.push('السعر المقترح');
    return miss;
  }
  // كل الناقص في خطوة معيّنة = ناقص الخطوة دي نفسها (لو ليها بوابة خاصة) + الناقص العام
  function stepMissing(n, st, generalMissing) {
    var out = (generalMissing || []).slice();
    if (Number(n) === 4) out = out.concat(step4Missing(st));
    var seen = {}, uniq = [];
    for (var i = 0; i < out.length; i++) { var k = String(out[i]); if (!seen[k]) { seen[k] = 1; uniq.push(out[i]); } }
    return uniq;
  }
  return { step4Missing: step4Missing, stepMissing: stepMissing, PRICE_WORD: PRICE_WORD };
});
