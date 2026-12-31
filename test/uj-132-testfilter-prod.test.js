'use strict';
// test/uj-132-testfilter-prod.test.js — قرار محمد 268521746 (٢٦ ديسمبر): فلتر الصفوف التجريبية شغال على برود.
//
// ٣١ ديسمبر — تصحيح: الفحص كان مثبّتًا على قرار ٢٢ ديسمبر (218010972) «الفلتر يتوقف على برود».
// القرار ده **اتلغى** في ٢٦ ديسمبر: نفس الفلتر بقى شغال على كل البيئات افتراضيًا، والإطفاء بمفتاح
// صريح FORCE_TEST_FILTER=0، والاستثناء المقصود بـD.withTest(). الفحص بقى يقيس القرار الساري
// (db.js:1299-1307) + يقيس السلوك نفسه على صفوف حقيقية مش على الأسماء.
//   node test/uj-132-testfilter-prod.test.js
// القاعدة: FORCE_TEST_FILTER=1 يشتغل في بيئة التيست بس. على برود (envguard.envOfCode = dashboard/prod)
// الفلتر لازم يبقى مقفول، والصفوف التجريبية تظهر بشارة «تجريبي» (public/app.js) بدل ما تختفي.
// 2026-12-22 (تعديل تست — قاعدة ١٠٤، قرار محمد 218010972): التأكيد القديم «تيست: noTest فيه شرط is_test»
// كان بيثبت عكس التصميم. noTest() بترجّع فراغ لما isTestEnv() تبقى true (كل صفوف بيئة التيست تجريبية
// أصلًا فمفيش داعي لفلتر)، وisTestEnv() بتقرا settings.env_name اللي البوت بيكتبه من نفس مفتاح البيئة.
// يعني لما المفتاح القسري يشتغل، noTest بتقصر وترجّع فراغ — والشرط الكامل مش بيتولّد في أي تركيبة
// بيئة يقدر التطبيق يعملها. فالتأكيد بقى يثبت الاقتران ده بدل ما يعتمد على مكان تشغيل التست.
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const TMP = path.join(ROOT, '.testdata', 'tf132');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });

let fails = 0;
let passes = 0;
const ok = (c, m, x) => { if (c) { passes++; console.log('  ✓ ' + m); } else { fails++; console.log('  ✗ ' + m + (x !== undefined ? ' — ' + x : '')); } };

const CHILD = [
  "const p = require.resolve('./envguard.js');",
  "require.cache[p] = { id: p, filename: p, loaded: true, exports: {",
  "  ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => {}, assertNotProdWrite: () => {},",
  "  drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false,",
  "  envOfPath: () => process.env.SCM_CODE_ENV || null, envOfCode: () => process.env.SCM_CODE_ENV || null,",
  "  stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),",
  "} };",
  "const D = require('./db');",
  // ٢٥ ديسمبر ٢٠٢٦ (مسار التيستات الفاضية): الفحص التالت كان بيفشل على قاعدة فاضية (مفيش settings.env_name)
  // وبيعدي على قالب الدريل (مختوم test) — يعني النتيجة كانت بتعتمد على مكان التشغيل مش على السلوك.
  // التيست بيثبّت ختم البيئة بنفسه قبل أي نداء، فالاقتران بيتقاس في الحالتين.
  "try { D.setSetting('env_name', process.env.SCM_CODE_ENV || ''); } catch (e) {}",
  "try { D.db.prepare('INSERT INTO operations(code,status,is_test) VALUES(?,?,?)').run('OP-TF-0','جاري التنفيذ',0); } catch (e) {}",
  "try { D.db.prepare('INSERT INTO operations(code,status,is_test) VALUES(?,?,?)').run('OP-TF-1','جاري التنفيذ',1); } catch (e) {}",
  "const _n = (fn) => { try { return (fn ? D.withTest(() => D.db.prepare('SELECT COUNT(*) n FROM operations').get().n) : D.db.prepare('SELECT COUNT(*) n FROM operations').get().n); } catch (e) { return 'err:' + e.message.slice(0, 60); } };",
  "const r = { tf: D.testFilterOn(), noTest: D.noTest('operations'), noTestParties: D.noTest('parties'),",
  "  isTestEnv: (typeof D.isTestEnv === 'function' ? D.isTestEnv() : null),",
  "  plain: _n(false), withTest: _n(true) };",
  "process.stdout.write('@@TF132@@' + JSON.stringify(r) + '@@END@@');",
].join('\n');

function run(codeEnv, force) {
  const env = Object.assign({}, process.env, { DATA_DIR: TMP, NODE_ENV: 'test', DIZIEL_KEEP_ALIVE_ON_REJECTION: '1' });
  if (codeEnv) env.SCM_CODE_ENV = codeEnv; else delete env.SCM_CODE_ENV;
  if (force === '0') env.FORCE_TEST_FILTER = '0'; else if (force) env.FORCE_TEST_FILTER = '1'; else delete env.FORCE_TEST_FILTER;
  const out = execFileSync(process.execPath, ['-e', CHILD], { cwd: ROOT, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const m = String(out).match(/@@TF132@@([\s\S]*?)@@END@@/);
  if (!m) throw new Error('مفيش مخرَج من العملية الابنة: ' + String(out).slice(-200));
  return JSON.parse(m[1]);
}

// القرار الساري (٢٦ ديسمبر): الفلتر شغال على برود افتراضيًا — والصف التجريبي مايظهرش إلا بـwithTest
const prod = run('dashboard', true);
ok(prod.tf === true, 'برود + FORCE_TEST_FILTER=1: الفلتر شغال', 'testFilterOn()=' + prod.tf);
ok(String(prod.noTest).includes('is_test'), 'برود: noTest(operations) بيرجّع شرط is_test', JSON.stringify(prod.noTest));
ok(String(prod.noTestParties).includes('is_test'), 'برود: noTest(parties) بيرجّع شرط is_test', JSON.stringify(prod.noTestParties));
ok(prod.plain === 1, 'برود: القراءة العادية بتشوف الصف الحقيقي بس (١ من ٢)', JSON.stringify(prod.plain));
ok(prod.withTest === 2, 'برود: withTest بتشوف صف الاختبار كمان (٢ من ٢)', JSON.stringify(prod.withTest));

// وبيئة التيست لسه بتقدر تشغّله قسرًا للتجربة
const tst = run('test', true);
ok(tst.tf === true, 'تيست + FORCE_TEST_FILTER=1: الفلتر شغال', 'testFilterOn()=' + tst.tf);
// 2026-12-22: على بيئة تيست noTest بتقصر وترجّع فراغ بالتصميم — التأكيد بيثبت الاقتران مش العكس
ok(tst.isTestEnv === true && tst.noTest === '', 'تيست: isTestEnv()=true فـnoTest بترجّع فراغ بالتصميم', JSON.stringify({ isTestEnv: tst.isTestEnv, noTest: tst.noTest }));

const plain = run('dashboard', false);
ok(plain.tf === true, 'برود من غير أي مفتاح: الفلتر شغال (الافتراضي)', 'testFilterOn()=' + plain.tf);
ok(plain.plain === 1 && plain.withTest === 2, 'برود من غير مفتاح: نفس السلوك — الفلتر شغال وwithTest بتشوف', JSON.stringify({ plain: plain.plain, withTest: plain.withTest }));

// مفتاح الطوارئ الوحيد: FORCE_TEST_FILTER=0
const kill = run('dashboard', '0');
ok(kill.tf === false, 'FORCE_TEST_FILTER=0: الفلتر بيتقفل (kill switch)', 'testFilterOn()=' + kill.tf);
ok(kill.plain === 2, 'FORCE_TEST_FILTER=0: القراءة العادية بتشوف صف الاختبار كمان', JSON.stringify(kill.plain));

const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
// ٣١ ديسمبر: الكود مابقاش بيقارن حرفيًا بـ=== 1 — بقى بيستخدم isTestVal (بتغطي true و1 و'1').
ok(/const isTestVal = \(v\) => v === true \|\| Number\(v\) === 1/.test(app), 'public/app.js فيه isTestVal بتغطي true و1');
ok(/isTestVal\(r\.is_test\)/.test(app), 'شارة الصف في القايمة بتستخدم isTestVal');
ok(/شيل علامة التيست/.test(app) && /علّم كتيست/.test(app), 'فيه مفتاح تعليم/شيل علامة التيست');

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ok' + passes + ' xx' + fails);
console.log('COUNTER ok=' + passes + ' bad=' + fails);
process.exit(fails ? 1 : 0);
