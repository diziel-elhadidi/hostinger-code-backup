// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): «الحد الائتماني» بقت «الجدارة الائتمانية» — النص الظاهر بس، مفيش تغيير في أي مفتاح أو قيمة.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const UI = ['public/app.js', 'public/i18n-en.js', 'i18n/catalog.json', 'errtext.js', 'portal.js', 'server.js', 'doccenter.js', 'opsagents.js', 'createguard.js', 'credit-gate.js'];
const old = 'الحد الائتماني', neu = 'الجدارة الائتمانية';
const offenders = UI.filter(f => read(f).indexOf(old) >= 0);
ok(offenders.length === 0, '١) مفيش أي ظهور للنص القديم في ملفات الواجهة/الرسائل', offenders.join(', '));
ok(read('public/app.js').indexOf(neu) >= 0, '٢) النص الجديد ظاهر في شاشات التطبيق');
ok(read('public/i18n-en.js').indexOf('"الجدارة الائتمانية":"Creditworthiness"') >= 0, '٣) القاموس الإنجليزي: Creditworthiness');
ok(read('public/i18n-en.js').indexOf(old) < 0, '٤) مفتاح القاموس القديم اتحدّث (مفيش نص عربي قديم)');
// مفيش تغيير في المفاتيح/القيم المخزّنة
ok(read('public/app.js').indexOf('credit_limit') >= 0 || read('portal.js').indexOf('credit_limit') >= 0, '٥) مفتاح credit_limit زي ما هو (متغيّرش)');
ok(read('portal.js').indexOf('credit_limit') >= 0, '٦) قراءة القيمة من العمود زي ما هي');
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
