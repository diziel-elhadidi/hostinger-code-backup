'use strict';
// ============================================================================
// test/SETTINGS-NUMBERS-NOT-IN-TEXT.test.js — ٣١ ديسمبر ٢٠٢٦ (أمر main)
//   «أي رقم بيحكم على فلوس وبيتقال للمستخدم لازم يتقرا من الإعدادات.»
//   الفحص ده بيمنع رجوع الأرقام المكتوبة في نص الواجهة: نسب الإداري/الوكيل/السداد/الوقت
//   المسموح/عمولة الشروط — كلها بقت من الإعدادات أو من غير رقم خالص.
//   node test/SETTINGS-NUMBERS-NOT-IN-TEXT.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 160) : '')); } };
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// ١) نصوص الواجهة اللي كانت فيها النسب
const APP = rd('public/app.js');
ok(APP.indexOf('٣٪ إداري + ٢٪ وكيل') < 0, '١) مفيش «٣٪ إداري + ٢٪ وكيل» مكتوبة في الواجهة');
ok(APP.indexOf('النسب من شاشة الإعدادات') > 0, '٢) النص بقى بيحيل على الإعدادات');
const EN = rd('public/i18n-en.js');
ok(EN.indexOf('٣٪ إداري + ٢٪ وكيل') < 0, '٣) الترجمة القديمة اتشالت');

// ١ب) نصوص تانية كانت فيها أرقام إعدادات
ok(APP.indexOf('٤٪ إداري') < 0, '١ب) مفيش «٤٪ إداري» (الإداري في الإعدادات ٣٪)');
ok(APP.indexOf('حتى ٥٪ مسموح بدون غرامة') < 0 && APP.indexOf('وحتى ٢٥٪') < 0, '١ج) حدود الحمولة مابتقولش ٥٪/٢٥٪ مكتوبين');
ok(APP.indexOf('٠٫٥٪ يوميًا بسقف ١٠٪') < 0, '١د) غرامة التأخير مابتقولش ٠٫٥٪/١٠٪ مكتوبين');
ok(APP.indexOf('إيزي كاش بـ0.5٪') < 0, '١و) النص الاحتياطي لغرامة السداد مابيكتبش نسبة إيزي كاش');
ok(/axle_grace_pct|داخل السماح/.test(APP), '١هـ) نص الحمولة بيشاور على السماح من الإعدادات');

// ٢) الصفحات القانونية: مفيش رقم نسبة مكتوب في النص الظاهر
const LEGAL = ['templates/legal/terms-index.html', 'templates/legal/privacy-index.html', 'templates/legal/account-deletion-index.html', 'templates/legal/terms.html'];
for (const f of LEGAL) {
  const h = rd(f);
  const bad = [
    /ونسبتها الحالية\s*[٠-٩\d]+\s*٪/,          // عمولة الوكيل
    /السداد على ثلاث دفعات:\s*[٠-٩\d]+\s*٪/,     // نسب السداد
    /تعدّي\s*[٠-٩\d]+\s*٪/,                     // وقت التحميل المسموح
    /نسبتها الحالية\s*[٠-٩\d]+\s*٪/
  ].filter((re) => re.test(h));
  ok(bad.length === 0, '٤) ' + f + ' مفيهوش نسبة مكتوبة في النص', bad.map(String).join(' '));
}

// ٣) العلامات موجودة بدل الأرقام
const T = rd('templates/legal/terms-index.html');
ok(/__AGENT_COMM_PCT__/.test(T), '٥) عمولة الوكيل علامة في القالب');
ok(/__PAY_DEPOSIT_PCT__/.test(T) && /__PAY_AFTER_LOAD_PCT__/.test(T) && /__PAY_BEFORE_UNLOAD_PCT__/.test(T), '٦) نسب السداد علامات');
ok(/__DET_OVER_PCT__/.test(T), '٧) وقت التحميل المسموح علامة');

console.log('\nSETTINGS-NUMBERS-NOT-IN-TEXT: ' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
