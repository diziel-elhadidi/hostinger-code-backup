'use strict';
// SIGNUP-PENDING-GUARD — guards.loginGuard بالاعتماديات الحقيقية (مش stubs) على حساب بوابة معلّق/مرفوض/معتمد.
//   node test/signup-pending-guard-sharp.test.js
const H = require('./_evharness').boot('sgnup2');
const G = require('../guards');
const mk = (role) => H.user('qa-sg2-' + role + '-' + Math.random().toString(36).slice(2, 6), role, { email_verified: 1 });
const sign = (uid, status) => H.ins('signups', { user_id: uid, kind: 'client', name: 'x', phone: '0100', status, created_at: new Date().toISOString() });
const row = (uid) => H.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
const guard = (uid) => G.loginGuard(row(uid), {}, {});

const p1 = mk('portal'); sign(p1, 'بانتظار المراجعة');
const r1 = guard(p1);
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد PENDING-BUT-CAN-ORDER — مسجّل ٢٩ ديسمبر): «بانتظار المراجعة» بيدخل ويطلب.
// الحارس ده على الدخول بس؛ التيست القديم كان بيفترض ٤٠٣ — غلط.
H.ok('بوابة معلّقة → دخول (قرار PENDING-BUT-CAN-ORDER)', r1 === null, JSON.stringify(r1).slice(0, 120));
H.ok('مفيش رسالة منع للبوابة المعلّقة', !r1 || !r1.msg, String(r1 && r1.msg).slice(0, 120));

const p2 = mk('portal'); sign(p2, 'مرفوض');
const r2 = guard(p2);
H.ok('بوابة مرفوضة → ٤٠٣ برسالة الرفض', !!r2 && r2.status === 403 && /تم رفض طلب التسجيل/.test(String(r2.msg || '')), JSON.stringify(r2).slice(0, 120));

const p3 = mk('portal'); sign(p3, 'معتمد');
H.ok('بوابة معتمدة → دخول', guard(p3) === null, JSON.stringify(guard(p3)).slice(0, 120));
const p4 = mk('portal');
H.ok('بوابة من غير سجل تسجيل → دخول (٢٥٤ حساب على برود)', guard(p4) === null, JSON.stringify(guard(p4)).slice(0, 120));
const a1 = mk('admin'); sign(a1, 'بانتظار المراجعة');
H.ok('أدمن معلّق → دخول (مايتقفلش)', guard(a1) === null, JSON.stringify(guard(a1)).slice(0, 120));
const e1 = mk('accountant'); sign(e1, 'بانتظار المراجعة');
H.ok('موظف معلّق → دخول', guard(e1) === null, JSON.stringify(guard(e1)).slice(0, 120));
const ap = mk('applicant'); sign(ap, 'بانتظار المراجعة');
H.ok('متقدم معلّق → دخول (يشوف حالة طلبه)', guard(ap) === null, JSON.stringify(guard(ap)).slice(0, 120));
const aud = Number(H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='login_blocked_signup'").get().c);
H.ok('المنع بيتسجل في التدقيق للمرفوض بس', aud >= 1, 'عدد السطور: ' + aud);
H.done();
