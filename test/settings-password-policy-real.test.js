'use strict';
// ============================================================================
// test/settings-password-policy-real.test.js — SETTINGS-PASSWORD-POLICY
//   العيب: «مفيش حقل لسياسة كلمة المرور في شاشة الإعدادات — الأدمن مش قادر يغيّرها من الواجهة».
//   pwpolicy.js بيقرا settings.password_policy، والسيرفر كان بيقبل المفتاح، بس الشاشة ماكانتش بتعرضه.
//   القياس هنا:
//     ١) الشاشة فيها الحقل وبتبعت المفتاح الصح
//     ٢) السيرفر بيقبل المفتاح (مش في SETTINGS_NOT_SAVED، وموجود في KNOWN)
//     ٣) الأثر الحقيقي: القيمة بتتخزن ⇒ pwpolicy بيفرضها على كلمات مرور فعلية لكل نوع حساب
//   التشغيل: node test/settings-password-policy-real.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-pwpolicy');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PP = require('../pwpolicy');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const SERVER = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const throwsMsg = (fn) => { try { fn(); return null; } catch (e) { return String(e && e.message || e); } };

try {
  // ١) الشاشة
  ok('شاشة الإعدادات فيها كارت سياسة كلمة المرور', APP.indexOf('function pwPolicyCard') > 0);
  ok('الكارت بيتحط في شاشة الإعدادات للأدمن', /if \(isAdmin\) main\.appendChild\(pwPolicyCard\(s\)\);/.test(APP));
  ok('الحفظ بيبعت password_policy برقمين', /api\('settings', \{ method: 'PUT', body: \{ password_policy: \{ partner: \+arDigits\(partner\.value\), staff: \+arDigits\(staff\.value\) \} \} \}\)/.test(APP));

  // ٢) السيرفر بيقبل المفتاح
  const known = /const KNOWN = \[([\s\S]*?)\];/.exec(SERVER);
  ok('password_policy في قايمة المفاتيح المعروفة', !!known && known[1].indexOf("'password_policy'") >= 0);
  const notSaved = /SETTINGS_NOT_SAVED = \[([\s\S]*?)\]/.exec(SERVER);
  ok('password_policy مش في «مش بيتحفظ لسه»', !notSaved || notSaved[1].indexOf('password_policy') < 0);

  // ٣) الافتراضي لما الإعداد غايب
  const d0 = PP.cfg();
  ok('الافتراضي: شريك ٨ · ستاف ١٦', d0.partner === 8 && d0.staff === 16, JSON.stringify(d0));

  // ٤) القيمة بتتخزن ⇒ بتتفرض فعلاً على كلمات مرور حقيقية
  D.setSetting('password_policy', { partner: 12, staff: 20 });
  const cfg = PP.cfg();
  ok('الإعداد اتخزن واتقرا (١٢ / ٢٠)', cfg.partner === 12 && cfg.staff === 20, JSON.stringify(cfg));
  ok('العميل على الحد ١٢', PP.minFor('client') === 12, PP.minFor('client'));
  ok('السواق والوكيل والمورد على ١٢', PP.minFor('driver') === 12 && PP.minFor('agent') === 12 && PP.minFor('supplier') === 12);
  ok('الأدمن والستاف على ٢٠', PP.minFor('admin') === 20 && PP.minFor('accountant') === 20);
  const mShort = throwsMsg(() => PP.assert('12345678901', 'client', bad));
  ok('كلمة مرور ١١ حرف للعميل ⇒ مرفوضة بالرقم الصح', !!mShort && mShort.indexOf('12') >= 0, mShort);
  ok('كلمة مرور ١٢ حرف للعميل ⇒ مقبولة', throwsMsg(() => PP.assert('123456789012', 'client', bad)) === null);
  const mStaff = throwsMsg(() => PP.assert('1234567890123456789', 'admin', bad));
  ok('١٩ حرف للأدمن ⇒ مرفوضة بـ٢٠', !!mStaff && mStaff.indexOf('20') >= 0, mStaff);
  ok('٢٠ حرف للأدمن ⇒ مقبولة', throwsMsg(() => PP.assert('12345678901234567890', 'admin', bad)) === null);

  // ٥) القيمة الغلط بترجع للافتراضي بدل ما تفتح الباب
  D.setSetting('password_policy', { partner: 3, staff: 999 });
  const bad2 = PP.cfg();
  ok('حد أقل من ٦ بيرجع للافتراضي ٨', bad2.partner === 8, JSON.stringify(bad2));
  ok('حد أكبر من ١٢٨ بيرجع للافتراضي ١٦', bad2.staff === 16, JSON.stringify(bad2));
} catch (e) {
  fail++; console.log('x CRASH — ' + (e && e.message));
}

console.log('\nSETTINGS-PASSWORD-POLICY real: ' + pass + ' ok / ' + fail + ' bad');
process.exit(fail ? 1 : 0);
