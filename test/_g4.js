'use strict';
// test/_g4.js — مساعد تحقق دفعة G4 (بنود العميل): عدّاد ok/x + بيئة قاعدة معزولة.
// التيستات بتشغله بدل ما تكرر الإعداد. مفيش أي كتابة على قاعدة حقيقية: DATA_DIR دايمًا مجلد مؤقت.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, l, x) {
  if (c) { pass++; console.log('ok ' + l); }
  else { fail++; console.log('x  ' + l + (x !== undefined ? ' — ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); }
}
function done(name) { console.log('\n' + name + ': ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0); }
function src(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
function tempDb(tag) {
  const DIR = path.join(os.homedir(), '.dz-test-g4-' + tag + '-' + process.pid);
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
  try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false } }; } catch (e) { }
  try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
  return { dir: DIR, D: require(path.join(ROOT, 'db')) };
}
// نافذة دالة في ملف: من سطر تعريفها لحد أول تعريف تاني في أول سطر (const/let/function).
// مش بنوازن الأقواس — الملف فيه قوالب نصية كتير؛ النافذة بتغطي جسم الدالة كامل بدون قص.
function fnBody(text, header) {
  const i = text.indexOf(header);
  if (i < 0) return null;
  const rest = text.slice(i + header.length);
  const m = /\n(?:const|let|var|async function|function) [A-Za-z0-9_$]+[ =]/.exec(rest);
  return header + (m ? rest.slice(0, m.index) : rest);
}
module.exports = { ROOT, ok, done, src, tempDb, fnBody };
