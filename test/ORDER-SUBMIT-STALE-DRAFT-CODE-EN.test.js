'use strict';
// ============================================================================
// ORDER-SUBMIT-STALE-DRAFT-CODE (تكملة) — الحارس لازم يمسك الرد **بشكل السيرفر
// الحقيقي** ({error, error_en}) مش نص مترجم واحد.
//   الشاشة الإنجليزية بتشوف «Unknown request number.» — والـregex العربي ماكانش بيمسكها.
//   التيست بياخد **نفس الدالة اللي في public/app.js** (مش نسخة) ويشغّلها على
//   أخطاء مبنية بنفس شكل apiRawCore: new Error(errMsgOf(j)) + e.data = j + e.status.
//   node test/ORDER-SUBMIT-STALE-DRAFT-CODE-EN.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');

// ناخد الدالة الحقيقية من الملف ونشغّلها — مفيش نسخة موازية
const i = src.indexOf('function dzIsStaleDraftErr(e)');
ok(i > 0, 'dzIsStaleDraftErr موجودة في public/app.js');
const body = i > 0 ? src.slice(i, src.indexOf('\n}', i) + 2) : '';
ok(body.length > 40, 'الدالة اتقرأت من الملف', body.length);
const dzIsStaleDraftErr = new Function(body + '; return dzIsStaleDraftErr;')();

// نفس اللي apiRawCore بيعمله: errMsgOf حسب اللغة + e.data = j + e.status
const errMsgOf = (j, lang) => (lang === 'en' && j && j.error_en) ? String(j.error_en) : ((j && j.error) ? String(j.error) : '');
function apiError(j, status, lang) {
  const e = new Error(errMsgOf(j, lang));
  e.data = j; e.status = status;
  return e;
}

const J_UNKNOWN = { error: 'رقم الطلب غير معروف.', error_en: 'Unknown request number.' };
const J_SENT = { error: 'هذا الطلب أُرسل بالفعل.', error_en: 'This request has already been submitted.' };

// ١) الحالة اللي فشلت على البناء: شاشة إنجليزية
ok(dzIsStaleDraftErr(apiError(J_UNKNOWN, 400, 'en')) === true, 'شاشة إنجليزية: «Unknown request number.» بيمسكها');
// ٢) شاشة عربية
ok(dzIsStaleDraftErr(apiError(J_UNKNOWN, 400, 'ar')) === true, 'شاشة عربية: «رقم الطلب غير معروف.» بيمسكها');
// ٣) «أُرسل بالفعل» باللغتين
ok(dzIsStaleDraftErr(apiError(J_SENT, 400, 'en')) === true, '«already submitted» بالإنجليزي');
ok(dzIsStaleDraftErr(apiError(J_SENT, 400, 'ar')) === true, '«أُرسل بالفعل» بالعربي');
// ٤) أخطاء تانية ماتتمسكش (الحارس مش بيلخبط)
ok(dzIsStaleDraftErr(apiError({ error: 'اختار تاريخ ووقت التحميل — إجباريين في «ميعاد محدد».', error_en: 'Pick a pickup date and time.' }, 400, 'en')) === false, 'خطأ تاني مابيمسكش');
ok(dzIsStaleDraftErr(apiError({ error: 'حسابك لا يملك صلاحية طلب نقل.', error_en: 'No permission.' }, 403, 'en')) === false, 'خطأ صلاحيات مابيمسكش');
ok(dzIsStaleDraftErr(null) === false, 'null مابيرميش');
ok(dzIsStaleDraftErr(new Error('Unknown request number.')) === true, 'رسالة إنجليزية من غير data بتمسك');

// ٥) الكاتش بيستخدم الحارس ده (مش regex نصي)
const iCatch = src.indexOf('if (dzIsStaleDraftErr(e)) {');
ok(iCatch > 0, 'الـcatch بيستخدم الحارس');
ok(!/catch \(e\) \{[\s\S]{0,400}test\(String\(\(e && e\.message\)/.test(src), 'مفيش regex على e.message لوحده في الـcatch');

console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
process.exit(fail ? 1 : 0);
