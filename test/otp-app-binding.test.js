'use strict';
// test/otp-app-binding.test.js — بند «تطبيق العميل: الدخول بكود الإيميل بيرفض دايمًا (كوكي dzo بيترمي)».
// التطبيق معندوش جرّة كوكيز: dzo بيرمي وdid بيتولّد جديد كل طلب، فالتحقق كان false دايمًا.
// القاعدة الجديدة: التطبيق يبعت معرّفه في هيدر x-device-id، والربط يبقى عليه بدل الكوكي.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.OTPB_DIR || path.join(require('node:os').homedir(), '.dz-test-otpb');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const OTP = require('../otp');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } else { pass++; console.log('✓ ' + l); } };
const db = D.db;
const h = D.hashPw('Pw123456!');
const uid = Number(db.prepare('INSERT INTO users(username,name,role,salt,hash,active,must_change,email) VALUES(?,?,?,?,?,1,0,?)')
  .run('otp-app', 'otp app', 'portal', h.salt, h.hash, 'otp-app@example.com').lastInsertRowid);
const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
const DID = 'a'.repeat(32), DID2 = 'b'.repeat(32);
const reqHdr = (did) => ({ headers: { 'x-app-area': 'client', 'x-device-id': did } });
const reqCookie = (nonce) => ({ headers: { cookie: 'dzo=' + nonce } });

// ١) تطبيق: إصدار بربط الهيدر، ثم تحقق بلا أي كوكي
let oc = OTP.issue(u, DID);
ok(!!oc && !!oc.code, 'الكود اتولد', oc && !!oc.code);
ok(OTP.verify(u, oc.code, OTP.bindOf(reqHdr(DID))) === true, 'التطبيق: الكود بيعدي بهيدر x-device-id بدون كوكيز');

// ٢) نفس الجهاز بمعرّف تاني = مرفوض
db.prepare('UPDATE login_otp SET attempts=0 WHERE user_id=?').run(uid);
ok(OTP.verify(u, oc.code, OTP.bindOf(reqHdr(DID2))) === false, 'معرّف جهاز مختلف = مرفوض');

// ٣) المتصفح لسه شغال بالكوكي زي الأول
db.prepare('DELETE FROM login_otp WHERE user_id=?').run(uid);
const oc2 = OTP.issue(u, undefined);
const nonce = String(oc2.cookie).match(/dzo=([a-f0-9]+)/)[1];
ok(OTP.verify(u, oc2.code, OTP.bindOf(reqCookie(nonce))) === true, 'المتصفح: الكود بيعدي بكوكي dzo');

// ٤) من غير أي ربط = مرفوض
db.prepare('DELETE FROM login_otp WHERE user_id=?').run(uid);
const oc3 = OTP.issue(u, undefined);
ok(OTP.verify(u, oc3.code, OTP.bindOf({ headers: {} })) === false, 'من غير ربط خالص = مرفوض');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
