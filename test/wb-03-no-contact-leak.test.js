'use strict';
// ============================================================================
// WB-03 — ممنوع تسريب أرقام التواصل (التواصل محادثة داخل النظام)
//   node test/wb-03-no-contact-leak.test.js
//
// البند: رسائل الشات ممنوع تخرج فيها أرقام موبايل أو روابط خارجية — التواصل
// جوه النظام. التيست بينادي chat.scrub الحقيقي على نصوص فعلية ويتأكد إن الرقم
// والرابط بيتحجبوا، وإن الكلام العادي والنص العربي مايتغيّرش.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-wb03');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const C = require('../chat');

t('رقم موبايل مصري بيتحجب', () => {
  const r = C.scrub('كلمني على 01012345678');
  ok(r.redacted === true, 'الرقم ماحجبش');
  ok(!/01012345678/.test(r.body), 'الرقم لسه ظاهر: ' + r.body);
  ok(/\[رقم محجوب\]/.test(r.body), 'مفيش علامة الحجب: ' + r.body);
});

t('رقم بصيغة دولية بيتحجب', () => {
  const r = C.scrub('+20 100 123 4567 ده رقمي');
  ok(r.redacted === true, 'الرقم الدولي ماحجبش');
  ok(!/4567/.test(r.body), 'أرقام لسه ظاهرة: ' + r.body);
});

t('رقم بأرقام عربية بيتحجب', () => {
  const r = C.scrub('اتصل ٠١٠١٢٣٤٥٦٧٨');
  ok(r.redacted === true, 'الأرقام العربية ماحجبتش: ' + r.body);
});

t('رابط خارجي بيتحجب', () => {
  const r = C.scrub('شوف https://wa.me/201001234567');
  ok(r.redacted === true, 'الرابط ماحجبش');
  ok(!/https?:\/\//.test(r.body), 'الرابط لسه ظاهر: ' + r.body);
  ok(/\[رابط محجوب\]/.test(r.body), 'مفيش علامة حجب الرابط');
});

t('كلام عادي مايتغيّرش', () => {
  const r = C.scrub('التحميل بكرة الساعة ٩ في المخزن، راجع البوليصة');
  ok(r.redacted === false, 'كلام عادي اتحسب تسريب');
  ok(r.body === 'التحميل بكرة الساعة ٩ في المخزن، راجع البوليصة', 'الكلام العادي اتغيّر: ' + r.body);
});

t('أرقام قليلة (مش موبايل) ماتحجبش', () => {
  const r = C.scrub('الكمية ٢٠ طن والنقلة رقم 1234');
  ok(r.redacted === false, 'أرقام عادية اتحجبت: ' + r.body);
});

t('نص فاضي مايرميش', () => {
  const r = C.scrub('');
  ok(r.body === '' && r.redacted === false, 'النص الفاضي اتكسر');
  const r2 = C.scrub(null);
  ok(r2.body === '' && r2.redacted === false, 'null اتكسر');
});

t('الحجب بيتم قبل الحفظ — المسار بيستعمل scrub', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'chat.js'), 'utf8');
  const uses = (src.match(/scrub\(/g) || []).length;
  ok(uses >= 2, 'scrub مش مستخدمة في مسار الحفظ: ' + uses);
});

console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
process.exit(fail ? 1 : 0);
