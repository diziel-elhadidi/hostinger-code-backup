'use strict';
// ============================================================================
// TEST-STAMP-ACTOR-LOG-ONLY (قرار محمد ٢٨ ديسمبر عبر main)
//
//  ١) الصف اللي بيتعمل من **فاعل حقيقي** مايتوسمش `is_test` — الوسم من زارع البيانات بس.
//  ٢) الوسم الصريح من الزارع (`is_test: 1`) لسه بيتحط.
//  ٣) عدّاد الصحة `parties_test_tagged_with_activity` بيطلّع العملاء المتوسمين test وعليهم
//     طلبات/فواتير حقيقية — و> ٠ بتبقى warn (تبان في الوجه).
//
// التشغيل: node test/test-stamp-actor-log-only.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-stamp');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const H = require('../health');

(async () => {
  const t = D.now();
  // فاعل تيست: حساب users عليه is_test=1
  D.db.prepare('INSERT INTO users(username,role,party,active,is_test,created_at) VALUES(?,?,?,?,?,?)').run('qa-test-actor', 'admin', '', 1, 1, t);
  D.db.prepare('INSERT INTO users(username,role,party,active,is_test,created_at) VALUES(?,?,?,?,?,?)').run('qa-real-actor', 'admin', '', 1, 0, t);
  D.bump();

  console.log('== ١) الفاعل الحقيقي مايوسمش ==');
  const code1 = D.insert('parties', { name: 'عميل من فاعل حقيقي', type: 'عميل مباشر', phone: '01000001111', approval: 'معتمد', status: 'نشط', client_class: 'فرد', national_id: '29001011234536' }, 'qa-real-actor');
  const r1 = D.withTest(() => D.db.prepare('SELECT is_test FROM parties WHERE code=?').get(code1));
  ok('صف اتعمل من فاعل حقيقي ⇒ is_test = 0', !!r1 && Number(r1.is_test) === 0, JSON.stringify(r1));

  console.log('== ١ب) فاعل حسابه تيست: تسجيل بس، من غير وسم ==');
  const code2 = D.insert('parties', { name: 'عميل من فاعل تيست', type: 'عميل مباشر', phone: '01000002222', approval: 'معتمد', status: 'نشط', client_class: 'فرد', national_id: '29001011234537' }, 'qa-test-actor');
  const r2 = D.withTest(() => D.db.prepare('SELECT is_test FROM parties WHERE code=?').get(code2));
  ok('صف اتعمل من حساب is_test=1 ⇒ **مش** متوسم (log بس)', !!r2 && Number(r2.is_test) === 0, JSON.stringify(r2));

  console.log('== ٢) الزارع الصريح لسه بيوسم ==');
  const code3 = D.insert('parties', { name: 'عميل زارع تجريبي', type: 'عميل مباشر', phone: '01000003333', approval: 'معتمد', status: 'نشط', client_class: 'فرد', national_id: '29001011234538', is_test: 1 }, 'qa-real-actor');
  const r3 = D.withTest(() => D.db.prepare('SELECT is_test FROM parties WHERE code=?').get(code3));
  ok('is_test:1 صريح ⇒ متوسم', !!r3 && Number(r3.is_test) === 1, JSON.stringify(r3));

  console.log('== ٣) عدّاد الصحة ==');
  let h = H._checks.partiesTestTaggedCheck(D);
  ok('عميل متوسم من غير نشاط ⇒ العدّاد ٠ و ok', h.parties_test_tagged_with_activity === 0 && h.status === 'ok', JSON.stringify(h));
  // نشاط حقيقي على الصف المتوسم: طلب
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,created_at,is_test) VALUES(?,?,?,?,?,?,?,?)')
    .run('OF-STAMP-1', t.slice(0, 10), code3, 'القاهرة', 'أسيوط', 'جديد', t, 0);
  D.bump();
  h = H._checks.partiesTestTaggedCheck(D);
  ok('عميل متوسم وعليه طلب ⇒ العدّاد ١', h.parties_test_tagged_with_activity === 1, JSON.stringify(h));
  ok('و > ٠ ⇒ warn (تبان في الوجه)', h.status === 'warn', h.status);
  ok('اسم البند زي ما اتطلب', Object.prototype.hasOwnProperty.call(h, 'parties_test_tagged_with_activity'), Object.keys(h).join(','));
  const col = H.collect({ D, PUB: path.join(__dirname, '..', 'public'), appDir: path.join(__dirname, '..') });
  ok('البند داخل في collect (مش دالة يتيمة)', !!(col.checks && col.checks.parties_test_tagged), Object.keys(col.checks || {}).join(','));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
