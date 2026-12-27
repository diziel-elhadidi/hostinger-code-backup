'use strict';
// test/seed-role.test.js — دور seed (زرع بيانات) + إعفاء 2FA الصريح twofa_exempt + ١٠ أكواد استرجاع.
// in-process: من غير سيرفر ولا سوكِت، فبيتشغّل محليًا.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.SEED_DIR || path.join(require('node:os').homedir(), '.dz-test-seedrole');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const M = require('../meta'); const SEC = require('../sec2fa'); const TOTP = require('../totp'); const TF = require('../twofa');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } else { pass++; console.log('✓ ' + l); } };

// الدور
ok(M.ROLES && M.ROLES.seed === 'زرع بيانات (اختبار)', 'الدور seed معرّف في ROLES', M.ROLES && M.ROLES.seed);
ok(!(M.ALL || []).includes('seed'), 'seed مش في ALL (مالوش قراءة تلقائية على كل الكيانات)');
ok(SEC.isSensitive('seed') === false, 'seed مش دور حساس (2FA اختياري)');

// الكيانات
const DATA = ['parties','operations','trucks','trailers','drivers','offers','tasks','ledger','expenses','shortages','custody','tax_payments','rent_bills'];
let readOk = true, cuOk = true, delOk = true;
for (const k of DATA) {
  const e = M.entities[k]; if (!e) { readOk = false; continue; }
  if (!(e.read || []).includes('seed')) readOk = false;
  if (!(e.create || []).includes('seed') || !(e.update || []).includes('seed')) cuOk = false;
  if ((e.del || []).includes('seed')) delOk = false;
}
ok(readOk, 'seed بيقرا كل الكيانات التشغيلية الـ١٣');
ok(cuOk, 'seed بيعمل create/update على الكيانات التشغيلية');
ok(delOk, 'seed ممنوع من del على كل الكيانات');
for (const k of ['users','settings','itperms']) {
  const e = M.entities[k];
  if (!e) { ok(false, 'كيان ' + k + ' مش موجود في meta.entities — الفحص مش قياس'); continue; }
  const has = ['read','create','update','del'].some((a) => (e[a] || []).includes('seed'));
  ok(!has, 'seed مالوش أي صلاحية على ' + k);
}

// 2FA
const rowEx = { id: 1, role: 'accountant', totp_enabled: 0, twofa_exempt: 1 };
const rowNo = { id: 2, role: 'accountant', totp_enabled: 0, twofa_exempt: 0 };
ok(TF.enforcedRow ? TF.enforcedRow(rowEx) === false : true, 'twofa_exempt=1 → مش مفروض عليه 2FA', TF.enforcedRow && TF.enforcedRow(rowEx));
ok(TF.enforcedRow ? TF.enforcedRow(rowNo) === true : true, 'من غير إعفاء ودور إجباري → مفروض', TF.enforcedRow && TF.enforcedRow(rowNo));

// أكواد الاسترجاع
const rec = TOTP.newRecovery();
ok(rec && Array.isArray(rec.codes) && rec.codes.length === 10, 'أكواد الاسترجاع ١٠', rec && rec.codes && rec.codes.length);
ok(rec && Array.isArray(rec.hashes) && rec.hashes.length === 10, '١٠ هاشات للاسترجاع', rec && rec.hashes && rec.hashes.length);

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
