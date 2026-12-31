'use strict';
// ============================================================================
// test/offer-expiry-1231.test.js — مهلة العرض (قرار main ٣١ ديسمبر ٢٠٢٦)
//
// القاعدة: العرض بيقفل بعد `offer_expiry_hours` ساعة من إصداره · الفحص **وقت القبول** (lazy)
//   مش وظيفة مجدولة · الرفض بكود OFFER_EXPIRED ورسالة بتقول المدة · الرقم من الإعدادات
//   والافتراضي ٢٤ من ratedefaults (ممنوع رقم مكتوب في منطق القبول).
//
//   node test/offer-expiry-1231.test.js
// ============================================================================
const path = require('node:path');
const fs0 = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-offerexp-' + process.pid);
fs0.rmSync(DIR, { recursive: true, force: true }); fs0.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const OA = require(path.join(ROOT, 'offers-accept'));
const RD = require(path.join(ROOT, 'ratedefaults'));
const fs = require('node:fs');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

const H = 3600000;
const now = Date.parse('2026-12-31T12:00:00Z');
const at = (hoursAgo) => new Date(now - hoursAgo * H).toISOString();
const S = {};                       // إعدادات فاضية ⇒ الافتراضي
const S48 = { offer_expiry_hours: 48 };

console.log('\n== ١) الافتراضي ٢٤ ساعة من الإعدادات مش من الكود');
ok(RD.DEFAULT_OFFER_EXPIRY_HOURS === 24, 'الافتراضي في ratedefaults = ٢٤', RD.DEFAULT_OFFER_EXPIRY_HOURS);
ok(OA.offerExpiryHours({}) === RD.DEFAULT_OFFER_EXPIRY_HOURS, 'إعدادات فاضية ⇒ الافتراضي');
ok(OA.offerExpiryHours({ offer_expiry_hours: 48 }) === 48, 'إعداد ٤٨ ⇒ ٤٨');
ok(OA.offerExpiryHours({ offer_expiry_hours: 0 }) === RD.DEFAULT_OFFER_EXPIRY_HOURS, 'إعداد صفر/بايت ⇒ الافتراضي (مش عرض مفتوح للأبد)');

console.log('\n== ٢) العمر بيقفل العرض');
ok(OA.isOfferExpired({ market_at: at(25) }, S, now) === true, 'عرض عمره ٢٥ ساعة ⇒ منتهي (مرفوض)');
ok(OA.isOfferExpired({ market_at: at(23) }, S, now) === false, 'عرض عمره ٢٣ ساعة ⇒ مقبول');
ok(OA.isOfferExpired({ market_at: at(24) }, S, now) === false, 'على ٢٤ بالظبط ⇒ لسه مقبول (الحد «أكبر من»)');
ok(OA.isOfferExpired({ market_at: at(24.5) }, S, now) === true, 'وبعدها بنص ساعة ⇒ منتهي');

console.log('\n== ٣) تغيير الإعداد بيغيّر الحكم على نفس العرض');
ok(OA.isOfferExpired({ market_at: at(25) }, S48, now) === false, 'نفس الـ٢٥ ساعة مع إعداد ٤٨ ⇒ مقبول');
ok(OA.isOfferExpired({ market_at: at(49) }, S48, now) === true, 'و٤٩ ساعة مع ٤٨ ⇒ منتهي');

console.log('\n== ٤) وقت الإصدار: market_at الأول وبعده date');
ok(OA.offerIssuedAt({ market_at: at(2) }) === now - 2 * H, 'بيقرا market_at');
ok(OA.offerIssuedAt({ date: '2026-12-30' }) === Date.parse('2026-12-30T00:00:00Z'), 'وبيرجع لـdate لو market_at فاضي (تاريخ يوم = منتصف الليل UTC)');
ok(OA.offerIssuedAt({}) === null, 'مفيش وقت ⇒ null');
ok(OA.isOfferExpired({}, S, now) === false, 'عرض من غير وقت إصدار مابيتقفلش بالغلط (مش بنخترع رفض)');

console.log('\n== ٥) الفحص متوصل في مسار القبول نفسه');
const SRC = fs.readFileSync(path.join(ROOT, 'offers-accept.js'), 'utf8');
ok(/if \(action === 'accept'\) \{\s*\n\s*\/\/ OFFER-EXPIRY-1231/.test(SRC), 'الفحص أول حاجة جوه فرع accept — قبل أي كتابة');
ok(/'OFFER_EXPIRED'/.test(SRC), 'الرفض بكود OFFER_EXPIRED');
ok(/deny\('offers_accept_denied', 'expired'/.test(SRC), 'ومسجّل في التدقيق بسبب expired');
ok(/market_at,date FROM offers/.test(SRC), 'الاستعلام بيجيب وقت الإصدار');
ok(!/offer_expiry_hours[^\n]*24|24[^\n]*offer_expiry_hours/.test(SRC), 'مفيش ٢٤ مكتوب في منطق القبول');

console.log('\noffer-expiry-1231: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
