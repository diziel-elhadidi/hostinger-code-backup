'use strict';
// EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT — الفئة الفاضية مش إعفاء: عميل من غير client_class بيدفع عربون.
// من غير هارنس: بنشغّل paygate.checkMove على comp مبني بالإيد (الدالة بتقرا comp.maps.ops بس).
//   node test/empty-client-class-skips-deposit-code.test.js
const path = require('node:path');
const PG = require(path.join(__dirname, '..', 'paygate'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: ' + l); } };

const comp = (cls, price) => ({ maps: { ops: new Map([['OP-ECC', { code: 'OP-ECC', status: 'تحت التشغيل', c_class: cls, client_price: price, c_cur: 'EGP' }]]) }, R: { ledger: [] } });

// ١) فئة فاضية = بيدفع (مش إعفاء)
const r1 = PG.checkMove('OP-ECC', comp('', 1000));
ok(r1.ok === false, 'عميل بفئة فاضية مايتعفيش من العربون (البوابة مقفولة)', r1);
ok(r1.why !== 'CLIENT_EXEMPT', 'السبب مش «إعفاء فئة»', r1.why);
ok(Number(r1.required) > 0, 'العربون المطلوب محسوب أكبر من صفر', r1.required);

// ٢) قرار محمد ٢٨ ديسمبر ٢٠٢٦ (282241170): «الإعفاء = فئة شركة + بيانات كاملة» و«١٠٠٪ بس تعفي — مفيش استثناء».
//    ده ضيّق قرار ١٩ ديسمبر: «مقاول» و«مكتب» طلعوا من الإعفاء، و«شركة» بقت معفية بس لو docscore = ١٠٠٪.
//    (المصدر: paygate.js سطر ٢٢٣–٢٢٧ — القرار مكتوب في الكود نفسه.)
for (const cls of ['مقاول', 'مكتب']) {
  const r = PG.checkMove('OP-ECC', comp(cls, 1000));
  ok(r.ok === false && r.why !== 'CLIENT_EXEMPT', 'الفئة «' + cls + '» مش معفية بعد قرار ٢٨ ديسمبر', r);
}
// «شركة» من غير بيانات كاملة = مش معفية (fail-closed)
const rCo = PG.checkMove('OP-ECC', comp('شركة', 1000));
ok(rCo.ok === false && rCo.why !== 'CLIENT_EXEMPT', '«شركة» بلا بيانات كاملة مش معفية', rCo);
// «شركة» + بيانات ١٠٠٪ = معفية (بنحط docscore مزيّف ١٠٠٪ بدل قراءة القاعدة)
{
  const dsp = require.resolve('../docscore');
  const real = require.cache[dsp];
  require.cache[dsp] = { id: dsp, filename: dsp, loaded: true, exports: { partyScoreOf: () => ({ pct: 100, missing: [] }) } };
  const rEx = PG.checkMove('OP-ECC', comp('شركة', 1000));
  ok(rEx.ok === true && rEx.why === 'CLIENT_EXEMPT' && rEx.doc_pct === 100, '«شركة» + بيانات ١٠٠٪ = معفية', rEx);
  if (real) require.cache[dsp] = real; else delete require.cache[dsp];
}
const r3 = PG.checkMove('OP-ECC', comp('فرد', 1000));
ok(r3.ok === false, '«فرد» بيدفع عربون', r3);
const r4 = PG.checkMove('OP-ECC', comp(' ', 1000));
ok(r4.ok === false, 'مسافة واحدة = فاضية = بيدفع', r4);

// ٣) بند ١٠٤ TRIP-MOVES-WITH-NO-PRICE: فحص السعر قبل الإعفاء — نقلة بلا سعر **مقفولة** (why=NO_PRICE، ok=false)
//    عشان الإعفاء هنا معناه تتحرك بلا سعر خالص. (المصدر: paygate.js سطر ٢٢٠–٢٢١.)
const r5 = PG.checkMove('OP-ECC', comp('', 0));
ok(r5.ok === false && r5.why === 'NO_PRICE', 'سعر صفر = مقفول بسبب NO_PRICE (بند ١٠٤)', r5);
const r5b = PG.checkMove('OP-ECC', comp('شركة', 0));
ok(r5b.ok === false && r5b.why === 'NO_PRICE', 'سعر صفر مع «شركة» = مقفول برضه (السعر قبل الإعفاء)', r5b);
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
