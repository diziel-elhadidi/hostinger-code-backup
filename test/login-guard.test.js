// test/login-guard.test.js — بند 477: حارس الدخول الواحد.
// بيشتغل بموديول guards.js مباشرة بمُدخلات وهمية (deps) — مفيش قاعدة ولا شبكة.
// التشغيل: node test/login-guard.test.js
'use strict';
const G = require('../guards.js');

let calls = [];
const mk = (over) => Object.assign({
  D: { getSettings: () => ({ device_single_account: false }) },
  DV: {
    isBlocked: () => { calls.push('isBlocked'); return false; },
    ownerGate: (...a) => { calls.push('ownerGate'); calls.push('isAgent=' + a[5]); return null; },
    otherAccount: () => null,
  },
  PG: { loginBlockReason: () => null },
  PT: { loginBlockReason: () => null },
  OB: { loginBlockReason: () => null },
  lockdownOn: () => false,
  isLockOwner: () => false,
  wrongApp: () => null,
}, over || {});

const u = { id: 7, username: 'probe', role: 'staff', active: 1 };
const ctx = { did: 'd1', ua: 'UA', ip: '1.2.3.4', agent: true };
let fail = 0, pass = 0;
// ٢٥ ديسمبر ٢٠٢٦ (مسار التيستات الفاضية): كان بيطبع YES/NO (العدّاد الرسمي بيعد ✓/✗ فسجّل صفر)،
// وسطر النتيجة كان مكتوب فيه «10/10» بالنص — رقم بيكدب لو فحص اتشال أو اتخطى. بقى من العدّاد.
const ok = (name, cond) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name); } };

// 1) مسموح + تمرير isAgent
calls = [];
let r = G.loginGuard(u, ctx, mk());
ok('allowed -> null', r === null);
ok('ownerGate got isAgent=true', calls.includes('isAgent=true'));

// 2) isAgent=false
calls = [];
G.loginGuard(u, { did: 'd1', ua: 'UA', ip: '1.2.3.4' }, mk());
ok('ownerGate got isAgent=false', calls.includes('isAgent=false'));

// 3) الإغلاق الطارئ يمنع غير المالك
r = G.loginGuard(u, ctx, mk({ lockdownOn: () => true }));
ok('lockdown -> 503', r && r.status === 503 && r.action === 'login_blocked_lockdown');

// 4) الإغلاق الطارئ بيسمح للمالك
r = G.loginGuard(u, ctx, mk({ lockdownOn: () => true, isLockOwner: () => true }));
ok('lockdown + owner -> allowed', r === null);

// 5) جهاز محظور
r = G.loginGuard(u, ctx, mk({ DV: { isBlocked: () => true, ownerGate: () => null, otherAccount: () => null } }));
ok('blocked device -> 403', r && r.status === 403 && r.action === 'login_blocked_device');

// 6) رفض ownerGate
r = G.loginGuard(u, ctx, mk({ DV: { isBlocked: () => false, otherAccount: () => null, ownerGate: () => ({ ok: false, action: 'login_new_device', msg: 'm', need_device_code: true, notify: true }) } }));
ok('ownerGate reject -> 403 + need_device_code', r && r.status === 403 && r.need_device_code === true && r.notify === true);

// 7) قفل الحساب الواحد على الجهاز
r = G.loginGuard(u, ctx, mk({ DV: { isBlocked: () => false, ownerGate: () => null, otherAccount: () => 'other' }, D: { getSettings: () => ({ device_single_account: true }) } }));
ok('single account -> 403', r && r.status === 403 && r.action === 'login_device_other_account');

// 8) حساب معطّل
r = G.loginGuard({ id: 9, username: 'x', role: 'staff', active: 0 }, ctx, mk());
ok('inactive -> 403', r && r.status === 403);

// 9) مستخدم غير موجود
ok('no user -> null', G.loginGuard(null, ctx, mk()) === null);

console.log((fail ? 'RESULT FAIL ' : 'RESULT PASS ') + pass + '/' + (pass + fail));
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
