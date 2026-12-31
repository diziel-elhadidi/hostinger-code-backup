'use strict';
// ============================================================================
// SETTINGS-PASSWORD-POLICY — سياسة طول كلمة المرور من الإعدادات (pwpolicy.js)
//   node test/settings-password-policy.test.js
//
// البند: مفيش حقل لسياسة كلمة المرور في شاشة الإعدادات — الأدمن مش قادر يغيّرها من
// الواجهة. التيست بيغطي الجزء المبني: pwpolicy.cfg بيقرا settings.password_policy
// فعليًا من قاعدة البيانات، وminFor/assert بيستعملوا الأرقام دي، والقيم الغلط بترجع
// للافتراضي. الجزء الناقص (حقل الواجهة) مش مغطى هنا.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-pwpolicy');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const P = require('../pwpolicy');

t('الافتراضي: الشريك ٨ والستاف ١٦', () => {
  const c = P.cfg();
  ok(c.partner === 8, 'الشريك مش ٨: ' + c.partner);
  ok(c.staff === 16, 'الستاف مش ١٦: ' + c.staff);
  ok(P.DEFAULTS.partner === 8 && P.DEFAULTS.staff === 16, 'DEFAULTS غلط');
});

t('التصنيف: عميل/سواق/وكيل/مورد/مالك = شريك، غير كده ستاف', () => {
  for (const k of ['client', 'driver', 'agent', 'supplier', 'owner']) ok(P.sideOf(k) === 'partner', k + ' اتصنّف غلط');
  for (const k of ['admin', 'staff', 'fin_mgr', '', 'x']) ok(P.sideOf(k) === 'staff', k + ' اتصنّف غلط');
});

t('cfg بيقرا settings.password_policy الحقيقي من قاعدة البيانات', () => {
  D.setSetting('password_policy', { partner: 10, staff: 20 });
  const c = P.cfg();
  ok(c.partner === 10 && c.staff === 20, 'الإعداد المحفوظ ماتقراش: ' + JSON.stringify(c));
});

t('minFor بيستعمل القيمة المحفوظة لكل نوع حساب', () => {
  ok(P.minFor('client') === 10, 'العميل مش ١٠');
  ok(P.minFor('driver') === 10, 'السواق مش ١٠');
  ok(P.minFor('admin') === 20, 'الأدمن مش ٢٠');
});

t('assert بيرمي برسالة فيها الرقم الصح للنوع', () => {
  let msg = '';
  try { P.assert('123456789', 'admin', (m) => new Error(m)); } catch (e) { msg = e.message; }
  ok(/20/.test(msg), 'الرسالة مش فيها ٢٠: ' + msg);
  ok(P.assert('1234567890', 'client', (m) => new Error(m)) === true, 'كلمة ١٠ حروف للعميل المفروض تعدي');
});

t('القيم الغلط في الإعداد بترجع للافتراضي', () => {
  D.setSetting('password_policy', { partner: 3, staff: 999 });
  const c = P.cfg();
  ok(c.partner === 8 && c.staff === 16, 'القيم الغلط ماتصلّحتش: ' + JSON.stringify(c));
  D.setSetting('password_policy', { partner: 'x', staff: null });
  const c2 = P.cfg();
  ok(c2.partner === 8 && c2.staff === 16, 'القيم غير الرقمية ماتصلّحتش: ' + JSON.stringify(c2));
});

t('الإعداد ظاهر في GET /api/settings (server.js:370)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/password_policy:\s*\(\(\)\s*=>\s*\{\s*try\s*\{\s*return require\('\.\/pwpolicy'\)\.cfg\(\)/.test(src), 'الراوت مش بيرجّع password_policy من pwpolicy.cfg');
  ok(/'password_policy'/.test(src) && /D\.setSetting\('password_policy'/.test(src), 'مفيش مسار حفظ لـpassword_policy');
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
