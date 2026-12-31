'use strict';
// p12-credit-cap-4-checks.test.js — بند الشيت KA-CREDIT-CAP-4-MASKED (P12)
// البند بيقول: ٤ فحوص سقف ائتمان كانوا مستخفيين ورا كراش، وبعد الاسترجاع ٣٢ ناجح / ٤ فاشل،
// ومش معروف الكود غلط ولا التيست. التيست ده بيقيس السقف نفسه من غير أي فيكستشر جاهز:
// بيعمل الأطراف بنفسه (حد ٥٠٠٠٠ · حد ٠ · حد غير مسجل) وبيسأل collect.blockReason.
// القاعدة المقيسة (قرار محمد ٢٥/١٢ ١٠:٤٩م «منع مش تحذير» + ٣٠/١٢ «غير المحدد = كاش، البوابة على الآجل بس»):
//   آجل داخل الحد ⇒ يعدّي · آجل فوق الحد ⇒ over · حد صفر/غير مسجل + آجل ⇒ منع · كاش ⇒ يعدّي دايمًا.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-credit-cap-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'collect'));
const now = D.now();
const addParty = (code, name, limit) => D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,credit_limit) VALUES(?,?,?,?,?,?)').run(code, name, 'عميل', 'نشط', now, limit);
addParty('CAP-50', 'عميل بحد ٥٠ ألف', 50000);
addParty('CAP-0', 'عميل بحد صفر', 0);
addParty('CAP-NULL', 'عميل بحد غير مسجل', null);

// ---- ١) آجل داخل الحد ----
const r1 = C.blockReason('CAP-50', 1000, { payTerms: 'آجل' });
ok(r1 && r1.blocked === false, '١) حد ٥٠٠٠٠ وطلب ١٠٠٠ آجل ⇒ بيعدّي', r1);
ok(r1 && Number(r1.limit) === 50000, '١ب) الحد المقروء من parties.credit_limit = ٥٠٠٠٠ (مش صفر ولا undefined)', r1 && r1.limit);
ok(r1 && Number(r1.after) === 1000, '١ج) after = المستحق الحالي + قيمة الطلب = ١٠٠٠', r1 && r1.after);

// ---- ٢) آجل فوق الحد ----
const r2 = C.blockReason('CAP-50', 60000, { payTerms: 'آجل' });
ok(r2 && r2.blocked === true, '٢) حد ٥٠٠٠٠ وطلب ٦٠٠٠٠ آجل ⇒ منع (فوق السقف)', r2);
ok(r2 && /×1\.2/.test(String(r2.why || '')), '٢ج) الرسالة بتقول نسبة التجاوز ×1.2 — الرقم محسوب مش تقديري', r2 && r2.why);
ok(r2 && Number(r2.after) === 60000 && Number(r2.limit) === 50000, '٢ب) الأرقام: after ٦٠٠٠٠ على حد ٥٠٠٠٠', r2 && { after: r2.after, limit: r2.limit });

// ---- ٣) حد صفر + آجل ⇒ منع ----
const r3 = C.blockReason('CAP-0', 1000, { payTerms: 'آجل' });
ok(r3 && r3.blocked === true, '٣) حد صفر + آجل ⇒ منع (قرار محمد ٢٥/١٢ ١٠:٤٩م)', r3);
ok(r3 && /حده صفر/.test(String(r3.why || '')), '٣ب) رسالة حد صفر بتقول «حده صفر — مفيش آجل» (مش رسالة حد غير مسجل)', r3 && r3.why);

// ---- ٤) حد غير مسجل + آجل ⇒ منع بكود تاني ----
const r4 = C.blockReason('CAP-NULL', 1000, { payTerms: 'آجل' });
ok(r4 && r4.blocked === true, '٤) حد غير مسجل + آجل ⇒ منع', r4);
ok(r4 && /مفيش حد ائتماني متسجل/.test(String(r4.why || '')), '٤ب) رسالة الحد غير المسجل مختلفة عن رسالة حد صفر (المستخدم يعرف السبب)', r4 && r4.why);

// ---- ٥) الكاش مايتقفلش بالسقف (البوابة على الآجل بس) ----
const r5 = C.blockReason('CAP-0', 1000, { payTerms: 'كاش' });
ok(r5 && r5.blocked === false, '٥) حد صفر + كاش ⇒ بيعدّي (السقف مش بوابة كاش)', r5);
const r5b = C.blockReason('CAP-0', 1000);
ok(r5b && r5b.blocked === false, '٥ب) شرط دفع غير محدد = كاش ⇒ بيعدّي (قرار ٣٠/١٢)', r5b);

// ---- ٦) السقف معلومة محسوبة للعميل اللي لسه مالوش فواتير (مش null) ----
const r6 = C.blockReason('CAP-50', 0, { payTerms: 'آجل' });
ok(r6 && Number(r6.limit) === 50000, '٦) عميل بلا مستحقات: الحد لسه بيتقرا ٥٠٠٠٠ (مش بيرجع null)', r6 && r6.limit);

fs.rmSync(DIR, { recursive: true, force: true });
console.log('\np12-credit-cap-4-checks: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
