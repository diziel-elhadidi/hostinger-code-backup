'use strict';
// test/uj-ci-04.test.cjs — بند UJ-CI-04: ملفات تيست مكتوبة ومش بتتشغّل.
// القاعدة: أي ملف تيست في الشجرة لازم يكون مغطّى بخطوة في .github/workflows — ملف تيست مش بيتشغّل
// = تغطية وهمية (الفرع يطلع أخضر وهو عمره ما اشتغل). التيست ده بيعدّ ويقارن، وبيفشل على أي ملف جديد
// بره الأنماط اللي الـCI بيشغّلها.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const root = path.join(__dirname, '..');
const wf = fs.readFileSync(path.join(root, '.github', 'workflows', 'regression.yml'), 'utf8');

// الأنماط اللي الـCI بيشغّلها فعلًا (من الـworkflow نفسه، مش من الذاكرة)
const COVERED = [
  { name: 'test/*.js (عدا _*.js و run-all.js)', re: /for f in test\/\*\.js; do/, glob: (f) => /^test\/[^/]+\.js$/.test(f) && !/^test\/_/.test(f) && f !== 'test/run-all.js' },
  { name: 'test/*.test.cjs و test/*.check.cjs', re: /for f in test\/\*\.test\.cjs test\/\*\.check\.cjs; do/, glob: (f) => /^test\/[^/]+\.(test|check)\.cjs$/.test(f) },
  { name: 'test/evidence-gate.test.sh', re: /bash test\/evidence-gate\.test\.sh ops-tools\/evidence-gate\.sh/, glob: (f) => f === 'test/evidence-gate.test.sh' },
  { name: 'test/regression/sweep.js', re: /node test\/regression\/sweep\.js/, glob: (f) => f === 'test/regression/sweep.js' },
  { name: 'test/gate-exempt.test.sh و test/gate-skip-doc.test.sh', re: /bash test\/gate-exempt\.test\.sh/, glob: (f) => f === 'test/gate-exempt.test.sh' || f === 'test/gate-skip-doc.test.sh' }
];
for (const c of COVERED) ok(c.re.test(wf), 'الـCI بيشغّل: ' + c.name, '');

// كل ملفات التيست في الشجرة
function isTestFile(f) {
  if (/^test\/_[^/]*\.js$/.test(f)) return false;              // مساعدات بادئتها _ (اصطلاح الريبو) — مش تيستات
  if (f === 'test/run-all.js') return false;                      // المُجمِّع نفسه
  return /^test\/[^/]+\.(test|check)\.(js|cjs|mjs|sh)$/.test(f) || /^test\/[^/]+\.js$/.test(f) || /^test\/.*\.test\.sh$/.test(f) || /^test\/regression\/sweep\.js$/.test(f);
}
const all = [];
(function walk(dir) {
  for (const f of fs.readdirSync(path.join(root, dir))) {
    const rel = dir + '/' + f; const st = fs.statSync(path.join(root, rel));
    if (st.isDirectory()) { if (f === 'node_modules') continue; walk(rel); continue; }
    if (isTestFile(rel)) all.push(rel);
  }
})('test');
const covered = all.filter((f) => COVERED.some((c) => c.glob(f)));
const unrun = all.filter((f) => !covered.some((c) => c === f));
ok(all.length >= 300, 'عدد ملفات التيست في الشجرة معقول', String(all.length));
ok(unrun.length === 0, 'كل ملف تيست في الشجرة بيشغّله الـCI', unrun.slice(0, 8).join(' · '));
// وأي ملف تيست جديد بره test/ (مثال tools/ أو جذر الريبو) مش مسموح يفضل من غير تشغيل
// استثناء واحد مسمّى: planproof.test.cjs في الجذر بيفشل برّه بيئة الـCI (حارس البيئة بيرفض أي مسار
// مش /home/runner/work). مسجّل هنا صريح — مش تغطية وهمية: معروف ومكتوب، ومش بيتحسب «مغطّى».
const KNOWN_ROOT = ['planproof.test.cjs'];
// 2026-12-24 (قرار محمد صف ١٢١ — مفيش SKIP في بوابة النشر): التيستات اللي محتاجة loopback خرجت من
// مجموعة predeploy على السيرفر (السيرفر بيمنع 127.0.0.1) واتنقلت ops/postdeploy/ — ومكتوبة هنا بالاسم.
// اتقاسوا فعلًا في الساندبوكس (regression: PASS 22 · qa-tester-265: 10 ناجح 0 فاشل) — مش تغطية وهمية.
// بند مفتوح: يتشغّلوا في الـCI كخطوة منفصلة على ops/postdeploy/ (الـCI عنده loopback).
const KNOWN_POSTDEPLOY = ['ops/postdeploy/regression.test.js', 'ops/postdeploy/qa-tester-265.test.cjs'];
const stray = [];
for (const f of fs.readdirSync(root)) if (/\.(test|spec)\.(js|cjs|mjs)$/.test(f) && !KNOWN_ROOT.includes(f)) stray.push(f);
for (const d of ['tools', 'scripts', 'ops']) {
  const p = path.join(root, d); if (!fs.existsSync(p)) continue;
  (function walk(rel) {
    for (const f of fs.readdirSync(path.join(root, rel))) {
      const r2 = rel + '/' + f; let st; try { st = fs.statSync(path.join(root, r2)); } catch (e) { continue; }
      if (st.isDirectory()) { walk(r2); continue; }
      if (KNOWN_POSTDEPLOY.includes(r2)) continue;
        if (/\.(test|spec)\.(js|cjs|mjs)$/.test(f)) stray.push(r2);
    }
  })(d);
}
ok(stray.length === 0, 'مفيش ملف تيست بره test/ غير المعلَّن (الـCI مابيلمسوش)', stray.slice(0, 8).join(' · '));
const knownStill = KNOWN_ROOT.filter((f) => fs.existsSync(path.join(root, f)));
ok(knownStill.length === KNOWN_ROOT.length, 'الاستثناءات المعلَّنة لسه موجودة زي ما هي (مفيش استثناء ميت)', knownStill.join(' · '));

// ملاحظة البند الأصلية: ٤٠٩ ملف تيست على ١٨٣ فرع، ١٢ بس على برود — دَين نشر مش تغطية.
// اللي بنقدر نثبته هنا: اللي في الشجرة بيشتغل. الباقي بيتقفل لما الفروع تندمج.
console.log('\nملفات التيست في الشجرة: ' + all.length + ' · مغطّاة بـCI: ' + covered.length + ' · برّه التغطية: ' + unrun.length);
console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
