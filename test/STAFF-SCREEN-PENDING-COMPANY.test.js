'use strict';
// ============================================================================
// STAFF-SCREEN-PENDING-COMPANY — مين اللي بياخد «بانتظار مراجعة الشركة»؟
// ----------------------------------------------------------------------------
// الشك: حساب `QA-ADMIN` (id=731 · role=admin) بيشوف الرسالة على /app/staff/.
// المصدر الوحيد للنص في الريبو كله: `server.js:3092` — بوابة `u.role === 'applicant'`
//   (SIGNUP_INCOMPLETE). مفيش نسخة تانية في السيرفر ولا في حزمة تطبيق الموظفين
//   (`public/app/staff/main.dart.js` مفيهوش النص بالعربي ولا بالإنجليزي ولا فيه كود
//   SIGNUP_INCOMPLETE). فالسؤال: البوابة دي بتفتح على admin ولا لأ؟
// التيست بيجاوب بالسلوك: admin بيعدّي، applicant بيتقفل — على نفس الراوت.
// لو التيست ده عدّى، الرسالة اللي QA-ADMIN شافها مش من الكود ده.
//
// node test/STAFF-SCREEN-PENDING-COMPANY.test.js
// ============================================================================
const H = require('./_evharness').boot('pendingco');
const D = H.D;
const now = D.now();
for (const [t, c, ty] of [['users', 'it_officer', 'TEXT'], ['tasks', 'verified_at', 'TEXT'], ['tasks', 'verified_by', 'TEXT']]) {
  try { D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + ty); } catch (e) { /* موجود */ }
}

let PASS = 0; const FAILS = [];
const ok = (cond, label, x) => {
  if (cond) { PASS++; console.log('✓ ' + label); }
  else { FAILS.push(label + ' :: ' + JSON.stringify(x === undefined ? null : x)); console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
};

const ADMIN_U = H.user('adm_pendingco', 'admin', {});
const ADMIN = H.sess(ADMIN_U);
const APP_U = H.user('app_pendingco', 'applicant', { email: 'app.pending@gmail.com' });
const APP = H.sess(APP_U);
const MSG = 'بانتظار مراجعة الشركة';

const isGate = (r) => r.status === 403 && String(r.body || '').indexOf(MSG) >= 0;

(async () => {
  console.log('\n=== ١) admin على نفس الراوت: مفيش بوابة «بانتظار مراجعة الشركة» ===');
  const a1 = await H.call('GET', '/api/users', { cookie: ADMIN });
  ok(!isGate(a1), 'GET /api/users بحساب admin مش بيرجّع رسالة الانتظار', a1.status + ' ' + String(a1.body).slice(0, 120));
  const a2 = await H.call('GET', '/api/me', { cookie: ADMIN });
  ok(!isGate(a2), 'GET /api/me بحساب admin مش بيرجّع رسالة الانتظار', a2.status);
  ok(a2.status === 200 && a2.json && String(a2.json.user ? a2.json.user.role : a2.json.role) === 'admin',
    'الدور في /api/me = admin (الحساب سليم)', a2.status + ' ' + String(a2.body).slice(0, 160));

  console.log('\n=== ٢) applicant على نفس الراوت: البوابة بتقفل (زي ما هي مصممة) ===');
  const p1 = await H.call('GET', '/api/users', { cookie: APP });
  ok(isGate(p1), 'GET /api/users بحساب applicant ⇒ ٤٠٣ برسالة الانتظار', p1.status + ' ' + String(p1.body).slice(0, 160));
  ok(p1.json && p1.json.code === 'SIGNUP_INCOMPLETE', 'وكود الرد SIGNUP_INCOMPLETE (server.js:3119)', p1.json && p1.json.code);
  const _cs = p1.json && (p1.json.complete_signup === true || (p1.json.extra && p1.json.extra.complete_signup === true));
  ok(_cs, 'وفيه مخرج complete_signup عشان الشاشة تفتح خطوة الاستكمال', p1.json);

  console.log('\n=== ٣) المسارات المسموحة للمتقدّم (مفيش قفل كامل) ===');
  const p2 = await H.call('GET', '/api/me', { cookie: APP });
  ok(!isGate(p2), 'GET /api/me مسموح للمتقدّم (البوابة بتستثنيه)', p2.status);

  console.log('\n=== ٤) الحساب admin مش بيتحول لـapplicant في أي مكان ===');
  const R = require('./../roles');
  ok(R.normalizeRole('admin').role === 'admin', 'normalizeRole(admin) = admin', R.normalizeRole('admin').role);
  ok(R.normalizeRole('applicant').role === 'applicant', 'normalizeRole(applicant) = applicant', R.normalizeRole('applicant').role);

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log(FAILS.join('\n')); process.exitCode = 1; }
  H.done({ pass: PASS, fail: FAILS.length });
})();
