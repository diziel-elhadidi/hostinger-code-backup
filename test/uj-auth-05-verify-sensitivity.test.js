'use strict';
// UJ-AUTH-05 (2026-12-22): الحاجز لازم يمسك العملية الحساسة في أول مقطع أو آخر مقطع من المسار،
// مش أول مقطع بس — وقبل ما الراوترات تتشغّل.
// نسخة وكيل الأمان (instinct/auth-sec-1222) هي اللي على الفرع: الحاجز اتنقل لأول موزّع /api.
// اللي ضفناه فوقها: void (إبطال مستند/دفعة) — كانت ناقصة، وrevoke كانت موجودة عنده.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };

// guards.js بيسحب db — نجّهز مجلد دريل قبل التحميل (نفس قاعدة test/_drill.js)
let G = {};
try {
  const drill = require('./_drill');
  process.env.DATA_DIR = drill.mk('auth05');
  G = require(path.join(root, 'guards'));
} catch (e) { console.log('load guards: ' + e.message); G = {}; }

const UNVERIFIED = { username: 'u', role: 'executive', email_verified: 0, phone_verified: 0 };
const VERIFIED = { username: 'v', role: 'executive', email_verified: 1, phone_verified: 0 };
const gate = (u, p, m) => (typeof G.verifyGate === 'function' ? G.verifyGate(u, p, m) : null);

ok(typeof G.verifyGate === 'function', 'guards بيصدّر verifyGate');
if (typeof G.verifyGate === 'function') {
  ok(!!gate(UNVERIFIED, ['wallet', 'transfer'], 'POST'), 'wallet/transfer محجوب لغير المتحقق');
  ok(!!gate(UNVERIFIED, ['operations', 'ORD-1', 'settle'], 'POST'), 'operations/:code/settle محجوب');
  ok(!!gate(UNVERIFIED, ['ledger', '7', 'approve'], 'POST'), 'ledger/:id/approve محجوب');
  ok(!!gate(UNVERIFIED, ['payments', '3', 'void'], 'POST'), 'payments/:id/void محجوب (اللي ضفناه)');
  ok(!!gate(UNVERIFIED, ['sessions', '9', 'revoke'], 'DELETE'), 'sessions/:id/revoke محجوب');
  ok(!!gate(UNVERIFIED, ['users', '5', 'grant'], 'PUT'), 'users/:id/grant محجوب (نسخة وكيل الأمان)');
  ok(gate(UNVERIFIED, ['operations', 'ORD-1'], 'GET') === null, 'قراءة العمليات مش محجوبة');
  ok(gate(VERIFIED, ['operations', 'ORD-1', 'settle'], 'POST') === null, 'المتحقق بيعدي');
  ok(gate(null, ['wallet', 'transfer'], 'POST') === null, 'من غير مستخدم الحاجز مش شغله');
}

const g = fs.readFileSync(path.join(root, 'guards.js'), 'utf8');
ok(/void:\s*\[/.test(g), 'void مذكور في VERIFY_SENSITIVE');
ok(/revoke:\s*\[/.test(g), 'revoke مذكور في VERIFY_SENSITIVE');

const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const calls = (srv.match(/verifyGate\(/g) || []).length;
ok(calls >= 2, 'الحاجز بينده في أكتر من موضع (موزّع مبكر + القديم) — عدد المواضع: ' + calls);
const firstCallLine = srv.slice(0, srv.indexOf('verifyGate(')).split('\n').length;
// ٢٦ ديسمبر ٢٠٢٦: الرقم الجامد ١٥٠٠ بقى غلط لما الكود كبر (الحاجز بقى سطر ١٥٠٠ بالظبط وأول راوتر ١٦٥٣).
// الشرط الحقيقي مش رقم: الحاجز قبل أول راوتر موديول — وده اللي بيتقاس.
const firstRouterLine = srv.split('\n').findIndex((l) => /require\('\.\/[a-z0-9-]+'\)\.(route|publicRoute)\(/.test(l)) + 1;
ok(firstRouterLine > 0 && firstCallLine < firstRouterLine, 'أول نداء للحاجز (سطر ' + firstCallLine + ') قبل أول راوتر موديول (سطر ' + firstRouterLine + ')');

console.log(fails ? (fails + ' فشل') : 'كله نجح');
process.exit(fails ? 1 : 0);
