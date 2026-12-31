'use strict';
// test/no-hardcoded-rates.test.js — «قاعدة الحسبة الواحدة» (طلب محمد ٣١ ديسمبر ٢٠٢٦)
//   أي نسبة مالية في مسارات الفلوس لازم تيجي من الإعدادات/rates.js — مش رقم مكتوب في الكود.
//   الحارس بيمشي على ملفات الفلوس، بيصطاد أي رقم بيشبه نسبة، وبيسمح بس اللي في EXEMPT بسببه.
//   node test/no-hardcoded-rates.test.js
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

const FILES = ['compute.js', 'invoices.js', 'settle.js', 'moneyrule.js', 'rates.js', 'pricelayer.js', 'dwell.js', 'vatguard.js', 'adminfee.js', 'credit-gate.js', 'refundrule.js', 'spendgate.js'];

// نسبة مالية = كسر عشري صغير، أو قسمة على ١٠٠، أو ضرب في معامل ضريبة/إداري
const RATE = /(^|[^0-9._])(0\.0[1-9]|0\.1[0-9]?|0\.2|0\.3|0\.4|0\.5|0\.7|0\.8|0\.9|1\.0[0-9]|1\.1[0-9]|3\s*\/\s*100|7\s*\/\s*100|50\s*\/\s*40)([^0-9]|$)/;

// استثناءات صريحة: كل واحد ليه سبب مكتوب. مفتاح: «ملف::الرقم»
const EXEMPT = {
  'compute.js::0.005': 'فرق سماحية للمقارنة بالقرش — مش نسبة',
  'compute.js::0.003': 'سماحية وزن افتراضية (كجم نسبة) — مش نسبة مالية',
  'compute.js::0.5': 'كسر ترتيب صفوف (_id) — مش نسبة',
  'compute.js::0.25': 'كسر ترتيب صفوف (_id) — مش نسبة',
  'compute.js::0.125': 'كسر ترتيب صفوف (_id) — مش نسبة',
  'compute.js::0.75': 'كسر ترتيب صفوف (_id) — مش نسبة',
  'invoices.js::0.005': 'فرق سماحية للمقارنة بالقرش — مش نسبة',
  'settle.js::0.005': 'فرق سماحية للمقارنة بالقرش — مش نسبة',
  'pricelayer.js::0.5': 'شرط مدى (n < 0.5) للتحقق من صحة النسبة القادمة من الإعدادات — مش نسبة',
  'invoices.js::0.01': 'سماحية مقارنة مبالغ (تساوي مجموع السطور/الضريبة) — مش نسبة',
  'vatguard.js::0.01': 'سماحية مقارنة بين الأساس والضريبة والإجمالي — مش نسبة',
  'moneyrule.js::0.9': 'حد أعلى للتحقق من صحة نسبة قادمة من الإعدادات (v < 0.9) — مش نسبة',
  'pricelayer.js::0.9': 'حد أعلى للتحقق من صحة نسبة قادمة من الإعدادات (v < 0.9) — مش نسبة',
  'compute.js::0.9': 'عتبة تصنيف عرض («ممتاز» عند التزام ٩٠٪) — مش حساب فلوس',
  'compute.js::0.3': 'سماحية مطابقة أطنان — مش نسبة مالية',
  'pricelayer.js::1.03': 'معامل في تعليق توضيحي (توثيق المعادلة) — مش حساب',
  'pricelayer.js::1.07': 'معامل في تعليق توضيحي (توثيق المعادلة) — مش حساب',
};

const found = [];
for (const f of FILES) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const code = line.split('//')[0];               // الكود قبل التعليق
    if (!RATE.test(code)) return;
    const m = code.match(RATE);
    const lit = m ? m[2].replace(/\s+/g, '') : '?';
    // سطر بيقرا من الإعدادات/المصدر الوحيد = مسموح (النسبة جايه من برّه)
    const fromSettings = /getSettings|setting\(|numSetting|resolveFor|rates\.|RATES\.|PL\.|num\('/.test(code);
    found.push({ file: f, line: i + 1, lit, key: f + '::' + lit, fromSettings, text: code.trim().slice(0, 90) });
  });
}

// أرقام افتراضية جوّه المصدر الوحيد rates.js = مسموحة بالتصميم، بس بتتعدّ وتتعرض
const defaultsInSource = found.filter((x) => x.file === 'rates.js' && !x.fromSettings);
const violations = found.filter((x) => !x.fromSettings && !EXEMPT[x.key] && x.file !== 'rates.js');
const exemptUsed = found.filter((x) => !x.fromSettings && EXEMPT[x.key] && x.file !== 'rates.js');
const settingsBacked = found.filter((x) => x.fromSettings);

console.log('ملفات مفحوصة: ' + FILES.filter((f) => fs.existsSync(path.join(ROOT, f))).length);
console.log('نسب مرشّحة اتلقطت: ' + found.length);
console.log('  · من الإعدادات/المصدر الوحيد (مسموحة): ' + settingsBacked.length);
console.log('  · استثناءات صريحة بسبب: ' + exemptUsed.length);
console.log('  · افتراضيات في المصدر الوحيد rates.js: ' + defaultsInSource.length);
console.log('  · مخالفات: ' + violations.length);
for (const d of defaultsInSource) console.log('  ~ ' + d.file + ':' + d.line + '  «' + d.lit + '» (افتراضي في المصدر الوحيد)');
for (const v of violations) console.log('  ✗ ' + v.file + ':' + v.line + '  «' + v.lit + '»  ' + v.text);
for (const e of exemptUsed) console.log('  · ' + e.file + ':' + e.line + '  «' + e.lit + '» — ' + EXEMPT[e.key]);
console.log(violations.length ? '\nFAILED — فيه ' + violations.length + ' نسبة مكتوبة في الكود' : '\nOK — مفيش نسبة مكتوبة بره الإعدادات');
process.exit(violations.length ? 1 : 0);
