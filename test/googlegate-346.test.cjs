'use strict';
// test/googlegate-346.test.cjs — بند ٣٤٦: دخول المالك بجوجل لازم توثيق بخطوتين جوه النظام.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.GGL_DIR || path.join(__dirname, '..', '.testdata-g346');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
require('../db');
const G = require('../googlegate');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

// المالك من غير توثيق جوه النظام: ممنوع — جوجل مش بديل عن كود التطبيق
let r = G.check({ user: { username: 'elhadidi', role: 'admin' }, totpEnabled: false, trusted: false, isOwner: true });
ok(r.allow === false && r.code === 'enroll_2fa' && r.enroll === true, 'المالك من غير 2FA: ممنوع + إلزام تفعيل', JSON.stringify(r));
ok(/جوجل/.test(r.message) && /خطوتين/.test(r.message), 'الرسالة بتشرح إن جوجل مش بيتخطى التوثيق');

// المالك وعليه توثيق لكن الجهاز مش موثوق: ممنوع — لازم كود التطبيق
r = G.check({ user: { username: 'elhadidi', role: 'admin' }, totpEnabled: true, trusted: false, isOwner: true });
ok(r.allow === false && r.code === 'needs_2fa', 'المالك بـ2FA وجهاز غير موثوق: ممنوع (كود التطبيق مطلوب)', JSON.stringify(r));

// المالك بـ2FA وجهاز موثوق: مسموح
r = G.check({ user: { username: 'elhadidi', role: 'admin' }, totpEnabled: true, trusted: true, isOwner: true });
ok(r.allow === true, 'المالك بـ2FA وجهاز موثوق: مسموح');

// مدير النظام من غير توثيق: ممنوع برضه (نفس الدرجة)
r = G.check({ user: { username: 'adm', role: 'admin' }, totpEnabled: false, trusted: false, isOwner: false });
ok(r.allow === false && r.code === 'enroll_2fa', 'مدير النظام من غير 2FA: ممنوع', JSON.stringify(r));

// المدير التنفيذي: ممنوع من غير توثيق
r = G.check({ user: { username: 'exec1', role: 'executive' }, totpEnabled: false, trusted: false, isOwner: false });
ok(r.allow === false && r.code === 'enroll_2fa', 'المدير التنفيذي من غير 2FA: ممنوع');

// موظف عادي من غير توثيق: مسموح زي الأول (مسار شغله ما اتكسرش)
r = G.check({ user: { username: 'sales1', role: 'sales' }, totpEnabled: false, trusted: false, isOwner: false });
ok(r.allow === true && r.code === 'ok_staff', 'الستاف العادي زي ما هو');

// مدير مبيعات (دور قسم) بيتطبع لـsales → مسموح
r = G.check({ user: { username: 'sm', role: 'sales_mgr' }, totpEnabled: false, trusted: false, isOwner: false });
ok(r.allow === true, 'مدير المبيعات (دور قسم) مش من الإدارة العليا');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
