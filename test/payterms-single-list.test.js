'use strict';
// ============================================================================
// TERMS-ONE-LIST — قايمة شروط الدفع واحدة في كل النظام.
//   العيب اللي كان: قايمتين مختلفتين — credit-gate.js:10 وinvoices.js:737.
//   «immediate» (أول اختيار في meta.js:118) كانت كاش في الأولى وغير معروفة في التانية،
//   فطلب «فوري» كان بيتعامل كاش في بوابة الائتمان ويدخل بوابة الائتمان في الفاتورة.
//   node test/payterms-single-list.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const PT = require(path.join(ROOT, 'payterms'));
if (typeof PT.classify !== 'function') {
  console.log('✗ payterms.classify مش موجود — القايمة الواحدة لسه مش متعملة');
  console.log('FAILED — ✓0 ✗1');
  process.exit(1);
}
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const cls = (v, want) => ok(PT.classify(v) === want, 'تصنيف «' + v + '» = ' + want, PT.classify(v));

console.log('\n== التصنيف');
cls('immediate', 'cash');
cls('فوري', 'cash');
cls('advance', 'cash');
cls('مقدم', 'cash');
cls('on_delivery', 'cash');
cls('عند التسليم', 'cash');
cls('كاش', 'cash');
cls('cash', 'cash');
cls('credit', 'credit');
cls('آجل', 'credit');
cls('آجل 30 يوم', 'credit');
cls('credit45', 'credit');
cls('', 'unknown');
cls('حاجة غريبة', 'unknown');

console.log('\n== قايمة واحدة: مفيش نسخة تانية في الكود');
const cg = fs.readFileSync(path.join(ROOT, 'credit-gate.js'), 'utf8');
const inv = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
ok(!/CASH_TERMS\s*=\s*\[/.test(cg), 'credit-gate.js مفيهاش قايمة كاش محلية');
ok(!/CASH_TERMS\s*=\s*\[/.test(inv), 'invoices.js مفيهاش قايمة كاش محلية');
ok(!/CREDIT_TERMS\s*=\s*\//.test(inv), 'invoices.js مفيهاش ريجيكس آجل محلي');
ok(/payterms/.test(cg) && /payterms/.test(inv), 'الاتنين بيقروا من payterms');

console.log('\n== الفشل المغلق في بوابة الائتمان');
// ٣٠ ديسمبر ٢٠٢٦ (قرار محمد 312477061): «الكاش أو شرط غير محدد يعدّي، البوابة على الآجل بس» —
//   المجهول = كاش في البوابة، مش آجل. الفحص القديم كان بيثبت العكس (فشل مغلق في البوابة).
ok(!/c === 'unknown' ? 'credit' : c/.test(cg), 'المجهول = كاش في البوابة (قرار محمد ٣٠ ديسمبر 312477061)');
// ١ يناير ٢٠٢٧ (قرار محمد عبر main: «ارفض»): الطلب اللي بيوصل السيرفر بلا طريقة سداد بيترفض ٤٠٠ —
//   فالطلب مابيوصلش للبوابة بلا شرط من الأساس، والبوابة تفضل على الآجل بس.
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/PAY-TERMS-REQUIRED-ON-CREATE/.test(srvSrc) && /طريقة السداد مطلوبة/.test(srvSrc), 'طلب بلا طريقة سداد بيترفض على السيرفر (قرار محمد ١ يناير)');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
