'use strict';
// test/verifygate-paths.test.js — UJ-AUTH-05: حاجز التحقق لازم يمسك العمليات الحساسة الحقيقية
// (settle · approve · payout …) اللي بتيجي في آخر المسار مش في p[0].
const G = require('../guards');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x  ' + l + (x ? ' — ' + x : '')); } };
const unverified = { username: 'u', email_verified: 0, phone_verified: 0 };
const verified = { username: 'v', email_verified: 1, phone_verified: 0 };
const gate = (p, m, u) => G.verifyGate(u === undefined ? unverified : u, p, m);
ok(!!gate(['operations', 'OP-1', 'settle'], 'POST'), 'POST operations/:code/settle → محجوز لغير المتحقق');
ok(!!gate(['operations', 'OP-1', 'unsettle'], 'POST'), 'POST operations/:code/unsettle → محجوز');
ok(!!gate(['ledger', 'L-1', 'approve'], 'POST'), 'POST ledger/:id/approve → محجوز');
ok(!!gate(['ledger', 'L-1', 'reject'], 'POST'), 'POST ledger/:id/reject → محجوز');
ok(!!gate(['wallet', 'x'], 'POST'), 'POST wallet/... → محجوز (زي الأول)');
ok(!!gate(['payout', 'x'], 'POST'), 'POST payout/... → محجوز (زي الأول)');
ok(!!gate(['transfer', 'x'], 'POST'), 'POST transfer/... → محجوز (زي الأول)');
ok(!gate(['operations', 'OP-1'], 'GET'), 'GET operations → مش محجوز');
ok(!gate(['operations', 'OP-1', 'settle'], 'GET'), 'GET settle → مش محجوز');
ok(!gate(['offers', 'OF-1'], 'POST'), 'POST offers → مش محجوز');
ok(!gate(['operations', 'OP-1', 'settle'], 'POST', verified), 'المتحقق يعدي');
ok(!gate(['operations', 'OP-1', 'settle'], 'POST', null), 'مفيش مستخدم → مش محجوز');
console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
