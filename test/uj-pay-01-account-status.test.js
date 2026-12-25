'use strict';
// ============================================================================
// UJ-PAY-01 — حالة حساب العميل: حساب الطرف الموقوف ما يدخلش البوابة،
//   والحساب المنتظر موافقة الشركة بيتقاله صريح. (الحجب نفسه في guards.js)
//   node test/uj-pay-01-account-status.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('pay01');
const D = H.D, ins = H.ins, now = D.now();
const PT = require('../portal');

ins('parties', { code: 'CL-ST', type: 'عميل مباشر', name: 'عميل موقوف', status: 'موقوف', approval: 'معتمد', created_at: now, is_test: 0 });
ins('parties', { code: 'CL-OK', type: 'عميل مباشر', name: 'عميل نشط', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });

const uStopped = { id: 910, username: 'st-1', role: 'portal', party: 'CL-ST', active: 1 };
const uActive = { id: 911, username: 'ok-1', role: 'portal', party: 'CL-OK', active: 1 };
const uPending = { id: 912, username: 'pd-1', role: 'portal', party: 'CL-OK', active: 1, perms: JSON.stringify({ pending: true }) };

const mStopped = PT.loginBlockReason(uStopped);
const mActive = PT.loginBlockReason(uActive);
const mPending = PT.loginBlockReason(uPending);

H.ok(mStopped && /موقوف/.test(mStopped), 'UJ-PAY-01: حساب طرف حالته «موقوف» بيتحجب عن الدخول برسالة واضحة', String(mStopped));
H.ok(mActive === null, 'UJ-PAY-01: الحساب النشط بيدخل عادي', String(mActive));
H.ok(mPending && /موافقة الشركة/.test(mPending), 'UJ-PAY-01: الحساب المنتظر موافقة الشركة بيتقاله إنه مستني التفعيل', String(mPending));

// الحجب متوصل فعلًا في بوابة الدخول (مش دالة لوحدها)
const guards = fs.readFileSync(path.join(__dirname, '..', 'guards.js'), 'utf8');
H.ok(/PT\.loginBlockReason\(u\)/.test(guards), 'UJ-PAY-01: بوابة الدخول بتنادي فحص حالة الحساب فعلًا (guards.js:44)', 'guards.js');

// تغيير الحالة لـ«نشط» بيفك الحجب من غير أي خطوة تانية
D.db.prepare("UPDATE parties SET status='نشط' WHERE code='CL-ST'").run();
H.ok(PT.loginBlockReason(uStopped) === null, 'UJ-PAY-01: أول ما الحالة ترجع «نشط» الحجب بيتشال', String(PT.loginBlockReason(uStopped)));

// ومفيش حالة تالتة بتعدي: أي حالة غير «نشط» بتحجب (whitelist)
for (const st of ['متوقف', 'معلق', '']) {
  D.db.prepare("UPDATE parties SET status=? WHERE code='CL-ST'").run(st);
  const m = PT.loginBlockReason(uStopped);
  H.ok(m && /موقوف/.test(m), 'UJ-PAY-01: أي حالة غير «نشط» بتحجب الدخول (' + (st || 'فاضية') + ')', String(m));
}

H.done('حالة حساب العميل — الموقوف بيتحجب من البوابة، والمنتظر موافقة بيتقاله، والنشط بيدخل');
process.exit(0);
