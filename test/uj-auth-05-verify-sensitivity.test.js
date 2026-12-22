'use strict';
// UJ-AUTH-05 (2026-12-22): الحاجز لازم يمسك العملية الحساسة في أي مكان من المسار، مش أول مقطع بس.
const path = require('node:path');
const fs = require('node:fs');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };

let V = {};
try { V = require(path.join(root, 'verifygate')); } catch (e) { console.log('load verifygate: ' + e.message); V = {}; }

const UNVERIFIED = { username: 'u', role: 'executive', email_verified: 0, phone_verified: 0 };
const VERIFIED = { username: 'v', role: 'executive', email_verified: 1, phone_verified: 0 };
const gate = (u, p, m) => (typeof V.verifyGate === 'function' ? V.verifyGate(u, p, m) : null);

ok(typeof V.verifyGate === 'function', 'verifygate بيصدّر verifyGate');
if (typeof V.verifyGate === 'function') {
  // المسار القديم (أول مقطع)
  ok(!!gate(UNVERIFIED, ['wallet', 'transfer'], 'POST'), 'wallet/transfer محجوب لغير المتحقق');
  // العمليات اللي كانت بتعدي: الحساس في آخر المسار
  ok(!!gate(UNVERIFIED, ['operations', 'ORD-1', 'settle'], 'POST'), 'operations/:code/settle محجوب (كان بيعدي)');
  ok(!!gate(UNVERIFIED, ['ledger', '7', 'approve'], 'POST'), 'ledger/:id/approve محجوب');
  ok(!!gate(UNVERIFIED, ['payments', '3', 'void'], 'POST'), 'payments/:id/void محجوب (جديد)');
  ok(!!gate(UNVERIFIED, ['sessions', '9', 'revoke'], 'DELETE'), 'sessions/:id/revoke محجوب (جديد)');
  ok(!!gate(UNVERIFIED, ['users', '5', 'revoke'], 'PUT'), 'users/:id/revoke محجوب (جديد)');
  // مفيش حجب زيادة
  ok(gate(UNVERIFIED, ['operations', 'ORD-1'], 'GET') === null, 'قراءة العمليات مش محجوبة');
  ok(gate(VERIFIED, ['operations', 'ORD-1', 'settle'], 'POST') === null, 'المتحقق بيعدي');
  ok(gate(null, ['wallet', 'transfer'], 'POST') === null, 'من غير مستخدم الحاجز مش شغله');
}
const g = fs.readFileSync(path.join(root, 'guards.js'), 'utf8');
ok(/require\('\.\/verifygate'\)/.test(g), 'guards.js بياخد الحاجز من verifygate (مصدر واحد)');

console.log(fails ? (fails + ' فشل') : 'كله نجح');
process.exit(fails ? 1 : 0);
