'use strict';
// 2026-12-21 (قرار محمد عبر main): التحقق لا يمنع الدخول — يمنع العمليات الحساسة.
// «متحقق» = إيميل مؤكد أو موبايل مؤكد. الأدمن مستثنى (حساب المالك إيميله غير متحقق).
const G = require('../guards');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const unv = { id: 1, role: 'operations', email_verified: 0, phone_verified: 0 };
const ev = { id: 2, role: 'operations', email_verified: 1, phone_verified: 0 };
const pv = { id: 3, role: 'driver', email_verified: 0, phone_verified: 1 };
const adm = { id: 4, role: 'admin', email_verified: 0, phone_verified: 0 };   // أدمن غير متحقق
const admOk = { id: 5, role: 'admin', email_verified: 1, phone_verified: 0 };   // المالك بعد تصحيح بياناته

ok('غير متحقق + تحويل فلوس (POST wallet) → مرفوض', !!G.verifyGate(unv, ['wallet', 'transfer'], 'POST'));
ok('غير متحقق + صرف مورد (POST settle) → مرفوض', !!G.verifyGate(unv, ['settle'], 'POST'));
ok('غير متحقق + اعتماد (POST approve) → مرفوض', !!G.verifyGate(unv, ['approve'], 'POST'));
ok('غير متحقق + صلاحيات (PUT users) → مرفوض', !!G.verifyGate(unv, ['users', '12'], 'PUT'));
ok('غير متحقق + قراءة النقلات → مسموح', G.verifyGate(unv, ['operations'], 'GET') === null);
ok('غير متحقق + إنشاء نقلة (POST operations) → مسموح', G.verifyGate(unv, ['operations'], 'POST') === null);
ok('غير متحقق + رفع مستند → مسموح', G.verifyGate(unv, ['documents', 'upload'], 'POST') === null);
ok('إيميل متحقق → مرفوض؟ لأ', G.verifyGate(ev, ['wallet'], 'POST') === null);
ok('موبايل متحقق → مسموح', G.verifyGate(pv, ['wallet'], 'POST') === null);
ok('أدمن غير متحقق → مرفوض زي أي حد (مفيش استثناء)', !!G.verifyGate(adm, ['wallet'], 'POST'));
ok('المالك بعد ما إيميله بقى متحقق → بيمر', G.verifyGate(admOk, ['wallet'], 'POST') === null);
ok('الرسالة عربية ومفهومة', /تأكيد حسابك/.test(G.VERIFY_MSG));
console.log('\nverifygate: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
