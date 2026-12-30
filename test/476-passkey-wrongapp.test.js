'use strict';
// ============================================================================
// بند ٤٧٦ — باب البصمة (passkey): الفحص الناقص الأخير من التلاتة المذكورين في عنوان البند
// («قفل الطوارئ» و«وقف الشريك» اتأكد إنهم بالفعل اتقفلوا قبل كده عن طريق guards.js +
//  test/passkey-476.test.cjs و test/loginlock-476.test.js الموجودين — اتحققت منهم هنا كمان بتشغيلهم).
//
// الناقص الوحيد المتبقي: «تطبيق الجلسة» (wrongApp) — مسار الباسورد العادي (server.js) بيتحقق
// إن الحساب مش بيدخل من تطبيق غلط (x-app-area) قبل ما يكمل الدخول، لكن دخول البصمة
// (webauthn.js loginFinish) كان بينادي guards.loginGuard من غير ما يمرّر wrongApp في deps
// (اللي افتراضيًا () => null في guards.js) ومن غير أي فحص مستقل زي مسار الباسورد — يعني
// حساب عميل/مورد ممكن يدخل بالبصمة من تطبيق الموظفين (أو العكس) من غير ما حد يوقفه.
//
// الإصلاح: نفس فحص wrongApp(req,u) اللي في مسار الباسورد (server.js) بالظبط — بنفس اسم
// حدث التدقيق login_wrong_app — بقى بيتعمل في webauthn.js كمان قبل الحارس العام، وبقى
// مُصدَّر من server.js عشان webauthn.js يقدر يستخدمه (require('./server').wrongApp).
//
//   node test/476-passkey-wrongapp.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const WA = fs.readFileSync(path.join(ROOT, 'webauthn.js'), 'utf8');

// ١) server.js: wrongApp بقت مُصدَّرة (كانت دالة محلية بس قبل كده)
// 2026-12-22: التصدير زاد visibleRow (تقنيع الرقم القومي، 222124503) — wrongApp لسه مصدَّرة جنب server،
// فالفحص بيقبل أسماء زيادة بعدها بدل ما يشترط إنها آخر اسم.
ok(/module\.exports\s*=\s*\{[^}]*\bserver\b[^}]*\bwrongApp\b/.test(SRV), 'server.js بيصدّر wrongApp بجانب server');

// ٢) webauthn.js: loginFinish بقى بيتحقق من wrongApp قبل الحارس العام (guards.loginGuard)
const lfIdx = WA.indexOf('async function loginFinish');
ok(lfIdx >= 0, 'loginFinish موجودة في webauthn.js');
const lgIdx = WA.indexOf("require('./guards').loginGuard(", lfIdx);
const waCheckIdx = WA.indexOf("require('./server').wrongApp(", lfIdx);
ok(waCheckIdx >= 0, "loginFinish بتنادي require('./server').wrongApp(req,u)");
ok(waCheckIdx >= 0 && lgIdx >= 0 && waCheckIdx < lgIdx, 'فحص wrongApp قبل حارس guards.loginGuard (نفس ترتيب مسار الباسورد في server.js)');

// ٣) الفحص بيسجّل نفس اسم حدث التدقيق المستخدم في مسار الباسورد (login_wrong_app) — تناسق للوحات التدقيق
const block = WA.slice(waCheckIdx, lgIdx);
ok(/login_wrong_app/.test(block), "تسجيل تدقيق باسم 'login_wrong_app' زي مسار الباسورد بالظبط");
ok(/403/.test(block), 'الرفض بكود 403 زي مسار الباسورد');
ok(/via:\s*'passkey'/.test(block), "التدقيق بيوضّح إن المحاولة كانت عن طريق البصمة (via:'passkey')");

// ٤) اتأكد إن مسار الباسورد الأصلي في server.js لسه بيعمل نفس الفحص (ما تغيّرش) — الاتساق بين المسارين
ok(/const wa = wrongApp\(req, u\); if \(wa\)/.test(SRV), 'مسار الباسورد العادي لسه بيعمل نفس فحص wrongApp (لم يتأثر)');

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK 476 (passkey wrongApp) — كل الفحوصات نجحت');
