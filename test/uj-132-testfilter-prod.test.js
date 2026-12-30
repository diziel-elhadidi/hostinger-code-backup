'use strict';
// test/uj-132-testfilter-prod.test.js — فلتر الصفوف التجريبية: القرار الساري ٢٦ ديسمبر ٢٠٢٦ (268521746).
//   node test/uj-132-testfilter-prod.test.js
// القراران:
//   • ٢٢ ديسمبر ٢٠٢٦ (218010972): المفتاح القسري FORCE_TEST_FILTER مايشتغلش على برود — الصفوف التجريبية تظهر بشارة.
//   • ٢٦ ديسمبر ٢٠٢٦ (268521746): **الأحدث والساري** — نفس الفلتر شغال على برود افتراضيًا،
//     والإطفاء بمفتاح صريح FORCE_TEST_FILTER=0، والاستثناء المقصود عبر D.withTest() أو show_test=1 للأدمن.
//   ٣٠ ديسمبر ٢٠٢٦ (قرار محمد عبر main): الفلتر يفضل شغال + الشارة «تجريبي» تتضاف مع الفلتر مش بدله.
// دليل حي (٣٠/١٢، تيست): حساب is_test=1 رفض الدخول «اسم المستخدم أو كلمة المرور غير صحيحة» والهاش صحيح،
//   وبنفس الحساب is_test=0 دخل فورًا — الفلتر شغال على التيست كمان.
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
  "try { D.setSetting('env_name', process.env.SCM_CODE_ENV || ''); } catch (e) {}",
  "const r = { tf: D.testFilterOn(), noTest: D.noTest('operations'), noTestParties: D.noTest('parties'),",
  "  isTestEnv: (typeof D.isTestEnv === 'function' ? D.isTestEnv() : null) };",
  "process.stdout.write('@@TF132@@' + JSON.stringify(r) + '@@END@@');",
].join('\n');

// forceVal: undefined = المفتاح مش موجود · '1' = مفعّل · '0' = مطفّي (kill switch)
function run(codeEnv, forceVal) {
  const env = Object.assign({}, process.env, { DATA_DIR: TMP, NODE_ENV: 'test', DIZIEL_KEEP_ALIVE_ON_REJECTION: '1' });
  if (codeEnv) env.SCM_CODE_ENV = codeEnv; else delete env.SCM_CODE_ENV;
  if (forceVal === undefined) delete env.FORCE_TEST_FILTER; else env.FORCE_TEST_FILTER = String(forceVal);
  const out = execFileSync(process.execPath, ['-e', CHILD], { cwd: ROOT, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const m = String(out).match(/@@TF132@@([\s\S]*?)@@END@@/);
  if (!m) throw new Error('مفيش مخرَج من العملية الابنة: ' + String(out).slice(-200));
  return JSON.parse(m[1]);
}

// ١) القرار الساري: على برود الفلتر شغال افتراضيًا (268521746)
const prod = run('dashboard', undefined);
ok(prod.tf === true, 'برود من غير أي مفتاح: الفلتر شغال (قرار ٢٦ ديسمبر 268521746)', 'testFilterOn()=' + prod.tf);
ok(typeof prod.noTest === 'string' && prod.noTest.length > 0, 'برود: noTest(operations) بيولّد شرط is_test فعلي', JSON.stringify(prod.noTest));
ok(typeof prod.noTestParties === 'string' && prod.noTestParties.length > 0, 'برود: noTest(parties) بيولّد شرط is_test فعلي', JSON.stringify(prod.noTestParties));

// ٢) القرار الأقدم (218010972) اتنسخ: المفتاح القسري مش بيقفل الفلتر — القيمة الافتراضية هي الشغالة
const prodForce = run('dashboard', '1');
ok(prodForce.tf === true, 'برود + FORCE_TEST_FILTER=1: الفلتر شغال برضه (نفس الافتراضي)', 'testFilterOn()=' + prodForce.tf);

// ٣) المفتاح الصريح بيطفي (kill switch) — الاستثناء المقصود للأدمن
const killed = run('dashboard', '0');
ok(killed.tf === false, 'برود + FORCE_TEST_FILTER=0: المفتاح الصريح بيطفي الفلتر', 'testFilterOn()=' + killed.tf);
ok(killed.noTest === '', 'برود والمفتاح مطفّي: noTest بترجّع فراغ (الصفوف التجريبية ظاهرة)', JSON.stringify(killed.noTest));

// ٤) بيئة التيست: نفس السلوك — الفلتر شغال، والمفتاح بيطفيه (دليل حي ٣٠/١٢: حساب is_test=1 مرفوض)
const tst = run('test', undefined);
ok(tst.tf === true, 'تيست: الفلتر شغال افتراضيًا', 'testFilterOn()=' + tst.tf);
const tstKilled = run('test', '0');
ok(tstKilled.tf === false, 'تيست + FORCE_TEST_FILTER=0: بيتطفي', 'testFilterOn()=' + tstKilled.tf);

// ٥) الشارة «تجريبي» موجودة مع الفلتر (قرار محمد ٣٠/١٢: الشارة تتضاف مع الفلتر مش بدله)
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/tag-test/.test(app) && /تجريبي/.test(app), 'public/app.js بيرسم شارة «تجريبي» على صفوف is_test');

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ok' + passes + ' xx' + fails);
console.log('COUNTER ok=' + passes + ' bad=' + fails);
process.exit(fails ? 1 : 0);
