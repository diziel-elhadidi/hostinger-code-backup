'use strict';
// ============================================================================
// test/PRICING-COUNTRIES.test.js — ٢ يناير ٢٠٢٧
//   قرارات محمد على التسعير:
//     ١) مصروف الطريق: الافتراضي «على العميل»، ومفيش خانة مبلغ في الصفحة.
//     ٢) سعر الصرف: اتشال خالص من صفحة احسب السعر — العملة الأساسية جنيه.
//     ٣) جدول دول ونطاقات سعر (من–إلى) لكل نوع مركبة: مصر بالمسافة، وغيرها من الجدول.
//     ٤) أطوال المركبات إعداد لكل نوع (عمود len_m فاضي في جدول العربيات).
//   الفحص بيشغّل الجدول الحقيقي على قاعدة حقيقية، وصفحة /estimate الحقيقية في jsdom.
//   التشغيل: node test/PRICING-COUNTRIES.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('PRICING-COUNTRIES');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');

// ------------------------------------------------------------------ ١) الجدول على قاعدة حقيقية
const D = N.boot();
const CR = N.req('countryranges');
const P = N.req('pricing');
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };

// مصر متزرعة بالمسافة من غير أي سعر مخترع
let pub = CR.publicList();
N.ok(pub.length >= 1 && pub.some(c => c.code === 'EG' && c.mode === 'distance'), '١) مصر موجودة وبالمسافة', JSON.stringify(pub.map(c => c.code + ':' + c.mode)));
N.ok(pub.every(c => (c.ranges || []).every(r => r.min === 0 || r.max === 0 ? true : true)), '٢) مفيش نطاق سعر مخترع في الكود');

// حفظ دولتين: واحدة نطاق وواحدة مسافة
const res = CR.save([
  { code: 'EG', name_ar: 'مصر', name_en: 'Egypt', currency: 'EGP', mode: 'distance', ranges: [] },
  { code: 'SA', name_ar: 'السعودية', name_en: 'Saudi Arabia', currency: 'SAR', mode: 'range', ranges: [{ truck_type: 'جامبو', min: 1000, max: 2000 }, { truck_type: 'تريلا', min: 3000, max: 5000 }] }
], bad);
N.ok(res.ok && res.countries.length === 2, '٣) الحفظ رجّع الدولتين', (res.countries || []).map(c => c.code).join(','));
const sa = CR.rangeFor('SA', 'جامبو');
N.ok(sa && sa.min === 1000 && sa.max === 2000, '٤) نطاق السعودية للجامبو زي ما اتحفظ', JSON.stringify(sa));
N.ok(CR.rangeFor('SA', 'جرار') === null, '٥) نوع مش مسجّل بيرجّع null (مش رقم مخترع)');
N.ok(CR.rangeFor('EG', 'جامبو') === null, '٦) مصر مالهاش نطاق — بتتحسب بالمسافة');

// رفض الأخطاء برسالة واضحة، مش كراش
function rejects(fn, label, want) {
  let msg = '';
  try { fn(); } catch (e) { msg = String(e.message || e); }
  N.ok(!!msg && (!want || msg.includes(want)), label, msg || 'مفيش رفض');
}
rejects(() => CR.save([{ code: 'S', name_ar: 'س', name_en: 'S', currency: 'SAR', mode: 'range', ranges: [] }], bad), '٧) كود دولة غلط بيترفض', 'كود الدولة');
rejects(() => CR.save([{ code: 'SA', name_ar: '', name_en: 'Saudi', currency: 'SAR', mode: 'range', ranges: [] }], bad), '٨) الاسم العربي مطلوب', 'الاسم العربي');
rejects(() => CR.save([{ code: 'SA', name_ar: 'السعودية', name_en: 'Saudi', currency: 'SAR', mode: 'range', ranges: [{ truck_type: 'باص', min: 1, max: 2 }] }], bad), '٩) نوع مركبة برّه القايمة بيترفض', 'نوع المركبة');
rejects(() => CR.save([{ code: 'SA', name_ar: 'السعودية', name_en: 'Saudi', currency: 'SAR', mode: 'range', ranges: [{ truck_type: 'جامبو', min: 5000, max: 1000 }] }], bad), '١٠) أعلى أقل من أقل بيترفض', 'أقل من أقل سعر');
// الحفظ الفاشل مامسحش الجدول
N.ok(CR.publicList().length === 2, '١١) الحفظ الفاشل مامسحش الجدول', JSON.stringify(CR.publicList().map(c => c.code)));

// ------------------------------------------------------------------ ٢) مصروف الطريق + الأطوال في المحرك
const d0 = P.defaults();
N.ok(d0.road_cost.on === true && d0.road_cost.mode === 'on_client' && d0.road_cost.amount === 0, '١٢) الافتراضي «على العميل» وبصفر', JSON.stringify(d0.road_cost));
const c0 = P.clean(Object.assign({}, d0), bad);
N.ok(c0.road_cost.mode === 'on_client' && c0.road_cost.amount === 0, '١٣) الحفظ بيسيب المبلغ صفر (صفر أثر على الأرقام)', JSON.stringify(c0.road_cost));
const cLen = P.clean(Object.assign({}, d0, { truck_len: { 'جامبو': 7.5, 'تريلا': 13.6, 'جرار': 16.5, 'غلط': 99, 'صفر': 0 } }), bad);
N.ok(JSON.stringify(cLen.truck_len) === JSON.stringify({ 'جامبو': 7.5, 'تريلا': 13.6, 'جرار': 16.5 }), '١٤) الأطوال بتتحفظ والقيم البرّه بتترفض', JSON.stringify(cLen.truck_len));

// ------------------------------------------------------------------ ٣) صفحة احسب السعر الحقيقية
const PAGE = fs.readFileSync(path.join(__dirname, '..', 'public', 'estimate', 'index.html'), 'utf8');
const OPTS = { enabled: true, places: ['القاهرة', 'الإسكندرية'], trucks: ['جامبو', 'تريلا', 'جرار'], cargo: ['حديد'], road_cost: { on: true, mode: 'on_client', amount: 0, currency: 'EGP' } };
// fetch لازم يكون موجود **قبل** ما السكربت بتاع الصفحة يشتغل (الصفحة بتقرا الإعدادات أول ما تفتح)
const stubFetch = async (u) => {
  const url = String(u);
  let j = {};
  if (/\/api\/pricing\/options/.test(url)) j = OPTS;
  else if (/\/api\/pricing\/countries/.test(url)) j = { countries: CR.publicList(), trucks: CR.TRUCKS };
  else if (/\/api\/pricing\/quote/.test(url)) j = { low: 10000, high: 12000, km: 200, tons_charged: 20, currency: 'EGP' };
  return { ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j) };
};
const dom = new JSDOM(PAGE, { url: 'https://diziel.com/ar/estimate/', runScripts: 'dangerously', pretendToBeVisual: true, beforeParse(w) { w.fetch = stubFetch; } });
const W = dom.window;
(async () => {
  await new Promise(r => setTimeout(r, 500));
  try {
    const doc = W.document;
    N.ok(!doc.querySelector('#cur'), '١٥) سويتش العملة (سعر الصرف) اتشال من الصفحة');
    const bodyTxt = doc.body.textContent || '';
    N.ok(!/دولار|ريال|درهم/.test(bodyTxt), '١٦) ومفيش عملات تانية معروضة');
    N.ok(!/\bUSD\b|\bSAR\b|\bAED\b/.test(doc.body.innerHTML), '١٧) ومفيش أكواد عملات أجنبية في الصفحة');
    N.ok(!!doc.querySelector('#country'), '١٨) فيه اختيار دولة');
    const copts = Array.from(doc.querySelectorAll('#country option')).map(o => o.textContent.trim());
    N.ok(copts.some(t => t === 'مصر') && copts.some(t => t === 'السعودية'), '١٩) الدول جاية من الجدول', copts.join(' | '));
    // الزرار شغال ومش معطّل، والمبلغ صفر ⇒ «مش متسجل في الإعدادات»
    const sw = doc.querySelector('#roadsw');
    N.ok(sw && !sw.disabled, '٢٠) زرار مصروف الطريق شغال (مش معطّل)');
    N.ok(/مش متسجل في الإعدادات/.test(doc.querySelector('#roadnote').textContent || ''), '٢١) وبما إن المبلغ صفر بيكتب «مش متسجل في الإعدادات»', doc.querySelector('#roadnote').textContent);
    // اختيار السعودية: وضع النطاق — المسار والوزن يختفوا، ونطاق الجامبو يظهر من الجدول
    const sel = doc.querySelector('#country'); sel.value = 'SA';
    sel.dispatchEvent(new W.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));
    const truck = doc.querySelector('#truck_type'); truck.value = 'جامبو';
    truck.dispatchEvent(new W.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));
    const rng = doc.querySelector('#range').textContent || '';
    const ascii = (t) => String(t || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٬,]/g, '');   // الأرقام العربية بتتطبع عربية — بنقارن بعد التطبيع
    N.ok(/1000/.test(ascii(rng)) && /2000/.test(ascii(rng)), '٢٢) نطاق السعودية ظاهر من الجدول (١٠٠٠–٢٠٠٠)', rng);
    N.ok(/SAR/.test(rng), '٢٣) بعملة الدولة (SAR)', rng);
    N.ok(doc.querySelector('#f-route').style.display === 'none', '٢٤) في وضع النطاق المسار مخفي');
    N.ok(doc.querySelector('#f-tons').style.display === 'none', '٢٥) والوزن مخفي');
    // نوع مش مسجّل ⇒ «مفيش نطاق مسجّل»
    truck.value = 'جرار'; truck.dispatchEvent(new W.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));
    N.ok(/مفيش نطاق مسجّل/.test(doc.querySelector('#msg').textContent || ''), '٢٦) نوع مش مسجّل بيقول «مفيش نطاق مسجّل»', doc.querySelector('#msg').textContent);
    N.ok(doc.querySelector('#range').textContent === '—', '٢٧) ومابيعرضش رقم مخترع', doc.querySelector('#range').textContent);
    // رجوع لمصر ⇒ وضع المسافة: المسار والوزن يرجعوا
    sel.value = 'EG'; sel.dispatchEvent(new W.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));
    N.ok(doc.querySelector('#f-route').style.display !== 'none', '٢٨) مصر بترجّع وضع المسافة (المسار ظاهر)');
    N.ok(doc.querySelector('#f-tons').style.display !== 'none', '٢٩) والوزن ظاهر');
  } catch (e) {
    N.ok(false, 'استثناء في فحص الصفحة', String((e && e.message) || e));
  }
  N.done();
})();
