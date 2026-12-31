'use strict';
// test/uj-132-testfilter-prod.test.js — قرار محمد 218010972: فلتر الصفوف التجريبية يتوقف على برود.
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
  "const r = { tf: D.testFilterOn(), noTest: D.noTest('operations'), noTestParties: D.noTest('parties'),",
  "  isTestEnv: (typeof D.isTestEnv === 'function' ? D.isTestEnv() : null) };",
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

// ٣١ ديسمبر ٢٠٢٦ (تصحيح تست): القاعدة اتغيّرت بقرار محمد ٢٦/١٢ (268521746) — فلتر التيست شغال
// على برود افتراضيًا، والإطفاء بمفتاح صريح FORCE_TEST_FILTER=0. الفحص بقى بيقيس القاعدة الجديدة.
const prod = run('dashboard', true);
ok(prod.tf === true, 'برود + FORCE_TEST_FILTER=1: الفلتر شغال (قرار ٢٦/١٢)', 'testFilterOn()=' + prod.tf);
ok(/is_test/.test(String(prod.noTest)), 'برود: noTest(operations) بيرجّع شرط is_test', JSON.stringify(prod.noTest));
ok(/is_test/.test(String(prod.noTestParties)), 'برود: noTest(parties) بيرجّع شرط is_test', JSON.stringify(prod.noTestParties));
const off = run('dashboard', '0');
ok(off.tf === false, 'برود + FORCE_TEST_FILTER=0: الفلتر مقفول (مفتاح الإطفاء)', 'testFilterOn()=' + off.tf);
ok(off.noTest === '', 'برود + الإطفاء: noTest بيرجّع فراغ', JSON.stringify(off.noTest));

// وبيئة التيست لسه بتقدر تشغّله قسرًا للتجربة
const tst = run('test', true);
ok(tst.tf === true, 'تيست + FORCE_TEST_FILTER=1: الفلتر شغال', 'testFilterOn()=' + tst.tf);
// 2026-12-22: على بيئة تيست noTest بتقصر وترجّع فراغ بالتصميم — التأكيد بيثبت الاقتران مش العكس
ok(tst.isTestEnv === true && tst.noTest === '', 'تيست: isTestEnv()=true فـnoTest بترجّع فراغ بالتصميم', JSON.stringify({ isTestEnv: tst.isTestEnv, noTest: tst.noTest }));

const plain = run('dashboard', false);
ok(plain.tf === true, 'برود من غير المفتاح: الفلتر شغال افتراضيًا (قرار ٢٦/١٢)', 'testFilterOn()=' + plain.tf);

const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
// ٣١ ديسمبر ٢٠٢٦ (تصحيح تست): الشارة موجودة، بس الشرط بقى isTestVal(r.is_test) بدل المقارنة المباشرة.
ok(/isTestVal\(r\.is_test\)/.test(app) && /tag-test/.test(app) && /تجريبي/.test(app), 'public/app.js بيرسم شارة «تجريبي» على صفوف is_test في القايمة العامة');

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ok' + passes + ' xx' + fails);
console.log('COUNTER ok=' + passes + ' bad=' + fails);
process.exit(fails ? 1 : 0);
