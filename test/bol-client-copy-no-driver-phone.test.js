'use strict';
// test/bol-client-copy-no-driver-phone.test.js — قرار محمد ٧:٢٢م (٢٥ ديسمبر ٢٠٢٦)
//   نسخة العميل من البوليصة (/api/portal/bols/<code>/print) **مفيش فيها تليفون السواق**،
//   والنسخة الداخلية **لسه فيها**. والرقم في البيانات المحفوظة ما اتلمسش (الفرق في العرض بس).
//   node test/bol-client-copy-no-driver-phone.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.BCP_DIR || path.join(require('node:os').homedir(), '.dz-test-bcp');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drilled: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const BOL = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const PHONE = '01009876543';

const snap = {
  route: { from_place: 'القاهرة', to_place: 'أسوان' },
  cargo: { desc: 'بضائع عامة', tons: 20 },
  truck: { plate: 'ط ص 123', type: 'تريلا ستارة', driver: { name: 'سواق البوليصة', phone: PHONE, license_no: 'LIC-9' } },
  shipper: { name: 'عميل البوليصة' },
  receiver: { name: 'المستلم' },
  money: { price: 5000 },
};
const bol = { bol_no: 'BL-T1', op_code: 'OP-T1', version: 1, status: 'valid', issued_at: '2026-12-20T10:00:00Z', verify_code: 'VC-1', snapshot: JSON.stringify(snap) };

const clientHtml = BOL.printHtml(bol, 'client', {});
ok(typeof clientHtml === 'string' && clientHtml.length > 500, 'BOL-نسخة-العميل: الصفحة بتترندر', String(clientHtml && clientHtml.length));
ok(clientHtml.indexOf(PHONE) < 0, 'BOL-نسخة-العميل: تليفون السواق مش موجود في نسخة العميل', (clientHtml.match(/\d{10,}/g) || []).slice(0, 3).join(','));

const internal = BOL.printHtml(bol, 'carrier', {});
ok(typeof internal === 'string' && internal.length > 500, 'BOL-نسخة-داخلية: الصفحة بتترندر', String(internal && internal.length));
ok(internal.indexOf(PHONE) >= 0, 'BOL-نسخة-داخلية: تليفون السواق لسه موجود', 'مش موجود');

ok(JSON.parse(bol.snapshot).truck.driver.phone === PHONE, 'BOL: الرقم في البيانات المحفوظة ما اتلمسش (الفرق في العرض بس)', 'اتلمس');

const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok(/String\(copyKey\) === 'client' && T && T\.driver/.test(src), 'BOL: الحجب في مكان واحد على نسخة العميل', 'مش موجود');

console.log('\nbol-client-copy-no-driver-phone: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
