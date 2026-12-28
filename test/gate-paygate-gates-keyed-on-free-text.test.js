'use strict';
// ============================================================================
// test/gate-paygate-gates-keyed-on-free-text.test.js (٢٨ ديسمبر ٢٠٢٦ — بند ١٦ من قايمة الفلوس)
//   «paygate.js:45 — تحصيل العميل بيتحدد بنص عربي في SQL».
//
//   المطلوب إثباته (والبند حالته «محتاج إثبات»): قرار التحصيل على النقلة بيتحدد
//   بـ**معنى** الحالة مش بتهجئتها. الاختبار ده بيشتغل على القاعدة الحقيقية:
//   بيزرع قيود تحصيل بنفس المعنى بتهجئات مختلفة، وقيود مش معتمدة، وقيود ملغاة،
//   وبيسأل `paygate.paidFor` — اللي بوابة التحميل بتستخدمه — عن المتحصل.
//   (الملف `paygate-collection-179.test.js` بيثبت دالة القرار نفسها؛ ده بيثبت
//    السلوك على البيانات المخزّنة، وده اللي كان بيتحدد بالحرف قبل كده.)
//   node test/gate-paygate-gates-keyed-on-free-text.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('paygate-keyed');
const D = require('../db');
const K = require('../compute');
const PG = require('../paygate');
const SK = require('../statuskeys');
const { ST } = require('../statuses');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const COL = ST.LEDGER_CLIENT_COLLECT;

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-PG', name: 'عميل بوابة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-PG', head_plate: 'ص ل ن 1', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-PG', client: 'CL-PG', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-PG', offer: 'OF-PG', status: 'تم التسليم', truck: 'TRK-PG', driver: 'DR-PG', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 10000, c_cur: 'جنيه' });
  H.D.bump();

  // ١) نفس المعنى بتهجئات مختلفة — كلها لازم تتحسب
  const approvedVariants = ['معتمد', 'تم الاعتماد', 'موافق', 'approved'];
  // ٢) مش معتمدة — ولا واحدة تتحسب
  const notApproved = ['بانتظار الاعتماد', 'مرفوض', 'قيد المراجعة', 'حالة مخترعة'];
  let i = 0;
  for (const rv of approvedVariants) H.ins('ledger', { operation: 'OP-PG', offer: 'OF-PG', type: COL, review: rv, net: 1000, currency: 'جنيه', date: today });
  for (const rv of notApproved) H.ins('ledger', { operation: 'OP-PG', offer: 'OF-PG', type: COL, review: rv, net: 500, currency: 'جنيه', date: today });
  // ٣) معتمد بس ملغي (void) — مايتحسبش
  H.ins('ledger', { operation: 'OP-PG', offer: 'OF-PG', type: COL, review: 'معتمد', net: 700, currency: 'جنيه', date: today, void: 'نعم' });
  // ٤) معتمد بس نوع تاني (مش تحصيل من عميل) — مايتحسبش
  H.ins('ledger', { operation: 'OP-PG', offer: 'OF-PG', type: 'مصروف', review: 'معتمد', net: 900, currency: 'جنيه', date: today });
  // ٥) عملة تانية — مايتحسبش في الجنيه
  H.ins('ledger', { operation: 'OP-PG', offer: 'OF-PG', type: COL, review: 'معتمد', net: 400, currency: 'دولار', date: today });
  H.D.bump();

  const comp = K.computeAll();
  const p = PG.paidFor(comp, 'OP-PG');
  const expected = approvedVariants.length * 1000;   // ٤ قيود × ١٠٠٠
  ok(p.collected === expected, '١) المتحصل = مجموع القيود المعتمدة بأي تهجئة (٤٠٠٠)', JSON.stringify(p) + ' vs ' + expected);
  ok(p.own === expected, '١) والقيود كلها على النقلة نفسها', p.own);

  // ٢) الحالة اللي مش معتمدة ما دخلتش في الحساب
  ok(p.collected !== expected + notApproved.length * 500, '٢) القيود غير المعتمدة مش محسوبة', p.collected);
  ok(p.collected !== expected + 700, '٢) والملغي (void) مش محسوب', p.collected);
  ok(p.collected !== expected + 900, '٢) والقيود من نوع تاني مش محسوبة', p.collected);
  ok(p.collected !== expected + 400, '٢) والعملة التانية مش محسوبة في الجنيه', p.collected);

  // ٣) الفرق بين المعنى والتهجئة: لو القرار كان بالحرف، قيد واحد بس كان اتحسب
  ok(p.collected !== 1000, '٣) مفيش اعتماد على تهجئة واحدة بعينها (مش ١٠٠٠)', p.collected);

  // ٤) حالة مجهولة = مفتاح فاضي ⇒ مايتحسبش (فشل مغلق، مش فشل مفتوح)
  const unknown = SK.resolveStatusKey('حالة مخترعة');
  ok(unknown.key === null && unknown.known === false, '٤) الحالة المجهولة مالهاش مفتاح (known=false)', JSON.stringify(unknown));
  ok(SK.resolveStatusKey('تم الاعتماد').key === 'approved' && SK.resolveStatusKey('معتمد').key === 'approved' && SK.resolveStatusKey('approved').key === 'approved', '٤) والثلاث تهجئات بترجع نفس المفتاح', JSON.stringify(SK.resolveStatusKey('تم الاعتماد')));

  // ٥) **بنيوي**: مفيش نص عربي في أي شرط SQL داخل paygate، والقرار من resolveStatusKey
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
  const sqlArabic = SRC.split('\n').filter((ln) => /\bWHERE\b/.test(ln) && /[\u0600-\u06FF]/.test(ln));
  ok(sqlArabic.length === 0, '٥) بنيوي: مفيش نص عربي في شروط SQL بـpaygate.js', sqlArabic.join(' | ').slice(0, 160));
  ok(/SK\.resolveStatusKey\(r\.review\)\.key === 'approved'/.test(SRC), '٥) بنيوي: القرار على مفتاح الحالة', 'resolveStatusKey');
  ok(SRC.indexOf("String(r.type || '') === String(ST.LEDGER_CLIENT_COLLECT)") > -1, '٥) بنيوي: ونوع القيد من الثابت مش من نص حر', 'ST');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
