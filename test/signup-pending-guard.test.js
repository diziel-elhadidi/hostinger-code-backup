'use strict';
// test/signup-pending-guard.test.js — ٢٢ ديسمبر ٢٠٢٦
// حساب بوابة اتسجل ولسه «بانتظار المراجعة» كان بيدخل عادي، وبعدها كل شاشة بوابة ترجّع ٤٠٤
// لأنه مالوش طرف (الطرف بيتعمل وقت الموافقة). الرسالة كانت موجودة في الكود بس مش بتتنادى
// على الحساب النشط (النداء كان جوه شرط !u.active).
// النطاق: portal بس — الأدمن والموظف والمتقدم بيدخلوا عادي (المتقدم لازم يشوف حالة طلبه).
const H = require('./_evharness').boot('sgnup');
const G = require('../guards');

const mk = (role, extra) => H.user('qa-sg-' + role + '-' + Math.random().toString(36).slice(2, 6), role, Object.assign({ email_verified: 1 }, extra || {}));
const sign = (uid, status) => H.ins('signups', { user_id: uid, kind: 'client', name: 'x', phone: '0100', status, created_at: new Date().toISOString() });
const deps = { PG: { loginBlockReason: () => null }, PT: { loginBlockReason: () => null } };
const guard = (uid) => G.loginGuard(H.db.prepare('SELECT * FROM users WHERE id=?').get(uid), {}, deps);

const p1 = mk('portal'); sign(p1, 'بانتظار المراجعة');
const r1 = guard(p1);
H.ok('بوابة معلّقة → منع', !!r1 && r1.status === 403, JSON.stringify(r1).slice(0, 100));
H.ok('ورسالة «بانتظار المراجعة»', !!r1 && /بانتظار المراجعة/.test(String(r1.msg || '')), String(r1 && r1.msg).slice(0, 100));

const p2 = mk('portal'); sign(p2, 'مرفوض');
const r2 = guard(p2);
H.ok('بوابة مرفوضة → منع برسالة الرفض', !!r2 && r2.status === 403 && /تم رفض طلب التسجيل/.test(String(r2.msg || '')), String(r2 && r2.msg).slice(0, 100));

const p3 = mk('portal'); sign(p3, 'معتمد');
H.ok('بوابة معتمدة → دخول', guard(p3) === null, JSON.stringify(guard(p3)).slice(0, 100));

const p4 = mk('portal');
H.ok('بوابة من غير سجل تسجيل → دخول (٢٥٤ حساب على برود)', guard(p4) === null, JSON.stringify(guard(p4)).slice(0, 100));

const a1 = mk('admin'); sign(a1, 'بانتظار المراجعة');
H.ok('أدمن معلّق → دخول (مايتقفلش)', guard(a1) === null, JSON.stringify(guard(a1)).slice(0, 100));
const e1 = mk('accountant'); sign(e1, 'بانتظار المراجعة');
H.ok('موظف معلّق → دخول', guard(e1) === null, JSON.stringify(guard(e1)).slice(0, 100));
const ap = mk('applicant'); sign(ap, 'بانتظار المراجعة');
H.ok('متقدم معلّق → دخول (يشوف حالة طلبه)', guard(ap) === null, JSON.stringify(guard(ap)).slice(0, 100));
const aud = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='login_blocked_signup'").get().c;
H.ok('المنع بيتسجل في التدقيق', aud >= 2, 'عدد السطور: ' + aud);
H.done();
