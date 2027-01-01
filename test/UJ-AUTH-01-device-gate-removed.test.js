'use strict';
// UJ-AUTH-01 — «شيل باب اعتماد الأجهزة» (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// العقد: مسار الدخول مابيستناش موافقة على الجهاز، والشاشة مابتوعدش بموافقة مش موجودة،
// وأمان الأجهزة الحقيقي (إلغاء جهاز · حظر جهاز) لسه شغال.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const DEV = fs.readFileSync(path.join(ROOT, 'devices.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

// ١) البوابة نفسها: الدالة مابترفضش أي جهاز
ok('UJ-AUTH-01 · ownerGate مابترجعش رد «بانتظار الموافقة»', !/return \{ action: 'login_owner_new_device'/.test(DEV));
ok('UJ-AUTH-01 · مفيش action اعتماد جهاز في مسار الدخول', !/login_owner_device_pending/.test(SRV));

// ٢) الحارس بيعدي لما البوابة مسموحة
const G = require('../guards');
const mkDeps = () => ({
  D: { db: { prepare: () => ({ get: () => ({ v: '0' }) }) }, getSettings: () => ({}) },
  DV: { isBlocked: () => false, ownerGate: () => ({ action: 'owner_device_new_login', ok: true }), otherAccount: () => null },
  PG: { loginBlockReason: () => null }, PT: { loginBlockReason: () => null }, OB: { loginBlockReason: () => null },
  lockdownOn: () => false, isLockOwner: () => false, wrongApp: () => null,
});
const r = G.loginGuard({ id: 5, username: 'u5', role: 'admin', active: 1, party: null },
  { did: 'd'.repeat(32), ua: 'x', ip: '10.0.0.5', req: { headers: {} }, device_code: '' }, mkDeps());
ok('UJ-AUTH-01 · جهاز جديد بيعدي من غير اعتماد', !r || !r.status, JSON.stringify(r));

// ٣) الشاشة: مفيش طابور اعتماد ومفيش أزرار اعتماد/رفض جهاز
ok('UJ-AUTH-01 · مفيش زرار اعتماد جهاز في الشاشة', !/reg-approve/.test(APP));
ok('UJ-AUTH-01 · مفيش زرار رفض جهاز في الشاشة', !/reg-reject/.test(APP));
ok('UJ-AUTH-01 · مفيش وعد «أي جهاز جديد ينتظر موافقتك»', !/أي جهاز جديد ينتظر موافقتك/.test(APP));
ok('UJ-AUTH-01 · مفيش «حساب المالك يدخل من الأجهزة المسجلة فقط»', !/حساب المالك يدخل من الأجهزة المسجلة فقط/.test(APP));

// ٤) الأمان اللي مالوش علاقة بالبوابة لسه موجود
ok('UJ-AUTH-01 · إلغاء تسجيل الجهاز لسه موجود', /reg-revoke/.test(APP) && /regRevoke/.test(DEV));
ok('UJ-AUTH-01 · حظر الجهاز لسه موجود', /'block'/.test(APP) && /isBlocked = \(userId, did\)/.test(DEV));

console.log('\nUJ-AUTH-01: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
