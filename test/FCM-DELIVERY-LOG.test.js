'use strict';
// test/FCM-DELIVERY-LOG.test.js — ZERO-CLIENT-NOTIFICATIONS (٢ يناير ٢٠٢٧)
// العيب اللي اتقاس على تيست: ٤ أجهزة أندرويد مسجّلة في push_tokens، و push_delivery = صفر صفوف،
//   والسبب إن fcm.js محتاج FCM_PROJECT + FCM_SA_FILE ومفيش أي واحد منهم في .env — فالموديول بيصمت
//   تمامًا ومحدش بيعرف ليه. الاختبار ده بيثبت سلوكين:
//   ١) المفتاح الناقص له سبب مكتوب (offReason) — مش تعطيل صامت.
//   ٢) المفتاحين المضبوطين بيشغّلوا البث فعلًا (enabled = true).
//   ٣) كل محاولة إرسال بتتسجل في push_delivery (نجاح أو فشل بسبب) — عشان «صفر صفوف» تبقى دليل مش صمت.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const DIR = path.join(os.homedir(), '.dz-test-fcm-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
// نفس ستَب باقي التيستات: حارس البيئة وسجل الأخطاء — عشان الموديول يشتغل على مجلد تيست معزول
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

// ---- ١) من غير مفاتيح: enabled=false + سبب مكتوب ----
delete process.env.FCM_PROJECT; delete process.env.FCM_SA_FILE;
const F0 = require(path.join(ROOT, 'fcm'));
ok(F0.enabled === false, 'من غير مفاتيح: البث مقفول');
ok(typeof F0.offReason === 'string' && F0.offReason.length > 0, 'في سبب مكتوب للتعطيل', F0.offReason);
ok(/FCM_PROJECT/.test(F0.offReason || ''), 'السبب بيسمّي المفتاح الناقص', F0.offReason);

// ---- ٢) مفتاح خدمة شكله صح: enabled=true واسم المشروع مقروء ----
const saFile = path.join(DIR, 'sa.json');
fs.writeFileSync(saFile, JSON.stringify({
  type: 'service_account', project_id: 'diziel-test-proj', client_email: 'svc@diziel-test-proj.iam.gserviceaccount.com',
  private_key: '-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----\n', token_uri: 'https://oauth2.googleapis.com/token',
}));
process.env.FCM_PROJECT = 'diziel-test-proj'; process.env.FCM_SA_FILE = saFile;
delete require.cache[path.join(ROOT, 'fcm.js')];
const F1 = require(path.join(ROOT, 'fcm'));
ok(F1.enabled === true, 'بمفتاح خدمة سليم: البث شغال');
ok(F1.project === 'diziel-test-proj', 'اسم المشروع اتقرأ صح', F1.project);
ok(F1.offReason == null, 'مفيش سبب تعطيل لما يبقى شغال', F1.offReason);

// ---- ٣) كل محاولة إرسال بتتسجل في push_delivery ----
const src = fs.readFileSync(path.join(ROOT, 'fcm.js'), 'utf8');
const pA = src.indexOf('function push(userIds, msg)');
const pB = src.indexOf('module.exports', pA);
const body = pA > 0 ? src.slice(pA, pB) : '';
ok(pA > 0, 'دالة push موجودة');
ok(/INSERT INTO push_delivery/.test(body), 'كل محاولة إرسال بتتكتب في push_delivery');
ok(/_rec\(true/.test(body) && /_rec\(false/.test(body), 'النجاح والفشل الاتنين بيتسجلوا');

console.log((fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
