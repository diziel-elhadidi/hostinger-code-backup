'use strict';
// test/passkey-476.test.cjs — بند ٤٧٦: باب البصمة (passkey) لازم يمرّ على نفس حارس الدخول:
// قفل الطوارئ (breakglass) · حظر الجهاز · وقف الشريك · قفل الحساب الواحد · الحساب المعطّل.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.PK_DIR || path.join(__dirname, '..', '.testdata-pk476');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const G = require('../guards');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const u = { id: 7, username: 'owner1', name: 'المالك', role: 'owner', active: 1 };
const deps = (o) => Object.assign({
  D, lockdownOn: () => false, isLockOwner: () => false, wrongApp: () => null,
  DV: { isBlocked: () => false, ownerGate: () => null, otherAccount: () => null },
  PG: { loginBlockReason: () => null }, PT: { loginBlockReason: () => null }, OB: { loginBlockReason: () => null },
}, o);
const ctx = { did: 'dev-1', ua: 'UA', ip: '1.2.3.4' };

// ---- ١) البصمة بتمرق على الحارس فعلاً (ربط الكود) ----
const wa = fs.readFileSync(path.join(__dirname, '..', 'webauthn.js'), 'utf8');
ok(/loginFinish[\s\S]*guards'\)\.loginGuard\(/.test(wa) || /require\('\.\/guards'\)\.loginGuard/.test(wa), 'دخول البصمة بينادي guards.loginGuard');
ok(/login_blocked_lockdown/.test(fs.readFileSync(path.join(__dirname, '..', 'guards.js'), 'utf8')), 'حارس الدخول فيه فحص الإغلاق الطارئ');

// ---- ٢) قفل الطوارئ بيقفل البصمة كمان ----
let r = G.loginGuard(u, ctx, deps({ lockdownOn: () => true }));
ok(r && r.status === 503 && r.action === 'login_blocked_lockdown', 'الإغلاق الطارئ بيوقف دخول البصمة', JSON.stringify(r));
r = G.loginGuard(u, ctx, deps({ lockdownOn: () => true, isLockOwner: () => true }));
ok(!r || r.status !== 503, 'مالك القفل مستثنى من الإغلاق الطارئ (ممر الاسترجاع)', JSON.stringify(r));

// ---- ٣) جهاز محظور ----
r = G.loginGuard(u, ctx, deps({ DV: { isBlocked: () => true, ownerGate: () => null, otherAccount: () => null } }));
ok(r && r.status === 403 && r.action === 'login_blocked_device', 'الجهاز المحظور ما بيدخلش بالبصمة', JSON.stringify(r));

// ---- ٤) وقف الشريك ----
r = G.loginGuard(u, ctx, deps({ PG: { loginBlockReason: () => 'حساب الشريك موقوف مؤقتًا' }, PT: { loginBlockReason: () => null }, OB: { loginBlockReason: () => null } }));
ok(r && r.status === 403 && /موقوف/.test(r.msg), 'وقف الشريك بيوقف البصمة', JSON.stringify(r));

// ---- ٥) قفل الحساب الواحد على الجهاز ----
const s = D.getSettings(); D.setSetting('device_single_account', true);
r = G.loginGuard(u, ctx, deps({ DV: { isBlocked: () => false, ownerGate: () => null, otherAccount: () => ({ id: 9 }) } }));
ok(r && r.status === 403 && r.action === 'login_device_other_account', 'قفل الحساب الواحد بيشتغل على البصمة', JSON.stringify(r));
D.setSetting('device_single_account', false);

// ---- ٦) حساب معطّل ----
r = G.loginGuard(Object.assign({}, u, { active: 0 }), ctx, deps());
ok(r && r.status === 403, 'الحساب المعطّل ما بيدخلش', JSON.stringify(r));

// ---- ٧) المسار السليم ----
r = G.loginGuard(u, ctx, deps());
ok(r == null || !r.status, 'الحساب السليم بيعدّي', JSON.stringify(r));

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
console.log(fail ? '' : 'OK 476 (passkey loginGuard) — كل الفحوصات نجحت');
process.exit(fail ? 1 : 0);
