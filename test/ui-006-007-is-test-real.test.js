'use strict';
// ============================================================================
// test/ui-006-007-is-test-real.test.js — UI-006 + UI-007
//   العيب: المطابقة البنكية كانت بتبعت is_test:1 ثابت (UI-006)، والقيد الجديد في
//   دفتر اليومية كان بيبدأ is_test:1 (UI-007). يعني شغل حقيقي بيتسجل «تيست»
//   وأي تقرير بيفلتر is_test بيدفن الرقم الحقيقي بدل ما يفشل.
//   الإصلاح في الواجهة (public/app.js): is_test من خانة المستخدم، الافتراضي ٠.
//   التيست ده بيقيس الحقيقة اللي بتهم: نفس الطلب اللي الشاشة بتبعته بيتسجل إزاي
//   في قاعدة البيانات، وهل تقرير الأرقام الحقيقية (GL.list من غير showTest) بيشوفه.
//   قبل = الجسم القديم (is_test:1 ثابت) · بعد = الجسم الجديد (is_test:0).
//   node test/ui-006-007-is-test-real.test.js
// ============================================================================
const D0 = require('./_drill').mk('uitest');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const fs = require('node:fs'), path = require('node:path');
const D = require('../db');
const GL = require('../gl');
const BANK = require('../bank');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const U = { username: 'acc1', role: 'accountant' };

const glBody = (isTest) => ({ entry_date: '2026-12-20', memo: 'قيد حقيقي من الشاشة', currency: 'EGP', is_test: isTest, lines: [
  { account_code: '1100', debit: 100, credit: 0, note: 'مدين' },
  { account_code: '3000', debit: 0, credit: 100, note: 'دائن' },
] });
// القراءة المباشرة بتتفلتر من db.js (is_test=0)، فبنقرا الصف اللي رجع من create نفسه أو من D.withTest
const flagOf = (id) => D.withTest(() => D.db.prepare('SELECT is_test, no FROM gl_entries WHERE id=?').get(+id));
const inRealReport = (no) => GL.list({}).some((e) => e.no === no);

try {
  GL.ensure(); BANK.ensure();

  // ١) قبل: الشاشة القديمة كانت بتبعت is_test:1 دايمًا ⇒ القيد الحقيقي اتسجل تيست واختفى من التقرير
  const before = GL.create(glBody(1), U);
  ok('قبل: القيد اتسجل is_test=1', flagOf(before.id).is_test === 1, JSON.stringify(flagOf(before.id)));
  ok('قبل: القيد مش ظاهر في تقرير الأرقام الحقيقية', inRealReport(before.no) === false, 'no=' + before.no);
  ok('قبل: القيد ظاهر بس في عرض التيست', GL.list({ showTest: true }).some((e) => e.no === before.no) === true);

  // ٢) بعد: الشاشة الجديدة بتبعت is_test:0 (الافتراضي) ⇒ القيد حقيقي وظاهر
  const after = GL.create(glBody(0), U);
  ok('بعد: القيد اتسجل is_test=0', flagOf(after.id).is_test === 0, JSON.stringify(flagOf(after.id)));
  ok('بعد: القيد ظاهر في تقرير الأرقام الحقيقية', inRealReport(after.no) === true, 'no=' + after.no);

  // ٣) الشاشة فعلاً بتبعت من الخانة (مش ثابت) — وافتراضي القيد ٠
  const glScreen = APP.slice(APP.indexOf('async function pageGLNew'), APP.indexOf('async function pageGLNew') + 9000);
  ok('شاشة القيد: الافتراضي is_test: 0', /const st = \{ entry_date: todayISO\(\), memo: '', ref: '', currency: 'EGP', is_test: 0,/.test(APP));
  ok('شاشة القيد: القيمة المبعوتة من الخانة', /is_test: testIn\.checked \? 1 : 0/.test(glScreen));
  ok('شاشة القيد: الخانة للأدمن بس', /\(me\.role === 'admin' \|\| me\.is_owner\) \? h\('label'[\s\S]{0,200}قيد تجريبي/.test(APP));

  // ٤) كشف البنك: نفس الحكاية — createStatement بيحترم is_test اللي جاي في الطلب
  const accId = Number(D.db.prepare("INSERT INTO bank_accounts (code,label,currency,active,is_test,created_at) VALUES ('BKT1','حساب اختبار التيست','EGP',1,0,?)").run(D.now()).lastInsertRowid);
  const stOld = BANK.createStatement({ account_id: accId, file_name: 'old.csv', is_test: 1, lines: [{ value_date: '2026-12-01', description: 'حركة', debit: 50, credit: 0 }] }, U);
  const stNew = BANK.createStatement({ account_id: accId, file_name: 'new.csv', is_test: 0, lines: [{ value_date: '2026-12-02', description: 'حركة', debit: 70, credit: 0 }] }, U);
  const stFlag = (fn) => D.withTest(() => D.db.prepare('SELECT is_test FROM bank_statements WHERE file_name=? ORDER BY id DESC LIMIT 1').get(fn)).is_test;
  ok('بنك قبل: الكشف اتسجل is_test=1', stFlag('old.csv') === 1, 'view=' + JSON.stringify(stOld && stOld.statement && stOld.statement.id));
  ok('بنك بعد: الكشف اتسجل is_test=0', stFlag('new.csv') === 0, 'view=' + JSON.stringify(stNew && stNew.statement && stNew.statement.id));
  const bankScreen = APP.slice(APP.indexOf("api('bank/statements', { method: 'POST'") - 600, APP.indexOf("api('bank/statements', { method: 'POST'") + 200);
  ok('شاشة البنك: مفيش is_test:1 ثابت', !/is_test: 1\b/.test(bankScreen));
  ok('شاشة البنك: is_test من الخانة', /is_test: testChk\.checked \? 1 : 0/.test(bankScreen));
} catch (e) {
  fail++; console.log('FAIL crash :: ' + (e && e.stack || e));
}

console.log('\nUI-006/UI-007 real: ' + pass + ' ok / ' + fail + ' bad');
process.exit(fail ? 1 : 0);
