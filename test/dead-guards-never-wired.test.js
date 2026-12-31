
'use strict';
// ============================================================================
// test/dead-guards-never-wired.test.js - DEAD-GUARDS-NEVER-WIRED
//   البند: ستة حراس مبنيين وصفر نداءات.
//   القياس الحالي (٢٥ ديسمبر ٢٠٢٦): ستة أسماء مصدّرة مالهاش نداء من برّه ملفها:
//     closeguard.canClose · drvgate.logStart · geo-guard.setAllow · paygate.requiredDeposit
//     guards.defaultLockdownOn · guards.defaultIsLockOwner
//   منهم اتنين مش ميتين فعلًا: guards بيمرّرهم كمراجع افتراضية (d.lockdownOn || defaultLockdownOn).
//   والباقي (٤) صفر تنفيذ في أي مكان — محتاجين قرار: يتوصلوا ولا يتشالوا.
//   node test/dead-guards-never-wired.test.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const H = require('./_evharness').boot('deadguards');

const ROOT = path.join(__dirname, '..');
const files = [];
(function walk(d) {
  for (const it of fs.readdirSync(d, { withFileTypes: true })) {
    if (it.name === 'node_modules' || it.name === '.git') continue;
    const p = path.join(d, it.name);
    if (it.isDirectory()) walk(p); else if (/\.(js|cjs)$/.test(it.name)) files.push(p);
  }
})(ROOT);
const srcs = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));

const countCalls = (name, skipFile) => {
  const re = new RegExp('\\b' + name + '\\s*\\(', 'g');
  let n = 0;
  for (const [f, t] of srcs) { if (f === skipFile) continue; const m = t.match(re); if (m) n += m.length; }
  return n;
};

const KNOWN = [
  // ٣١ ديسمبر ٢٠٢٦: canClose بقى موصول (٣ نداءات) — بيتأكد تحت مش في قايمة الأموات

  ['drvgate.js', 'logStart'],
  ['geo-guard.js', 'setAllow'],
  ['paygate.js', 'requiredDeposit']
];

for (const pair of KNOWN) {
  const file = pair[0], name = pair[1];
  const src = srcs.get(path.join(ROOT, file)) || '';
  H.ok('١) ' + file + ' بيصدّر ' + name, new RegExp('\\b' + name + '\\b').test(src), 'مصدّر');
  H.ok('١) ' + name + ' صفر نداء من برّه ملفه', countCalls(name, path.join(ROOT, file)) === 0, 'نداءات: ' + countCalls(name, path.join(ROOT, file)));
}

// canClose اتحوّل من حارس ميت لحارس موصول — البند بقى بيتأكد إنه بيتنادى فعلًا
{
  const n = countCalls('canClose', path.join(ROOT, 'closeguard.js'));
  H.ok('١ب) canClose بقى بيتنادى من برّه ملفه (اتوصل مش مات)', n > 0, 'نداءات: ' + n);
}

const G = fs.readFileSync(path.join(ROOT, 'guards.js'), 'utf8');
H.ok('٢) defaultLockdownOn مستعمل كمرجع افتراضي في guards.js', /d\.lockdownOn \|\| defaultLockdownOn/.test(G), 'مرجع');
H.ok('٢) defaultIsLockOwner مستعمل كمرجع افتراضي في guards.js', /d\.isLockOwner \|\| defaultIsLockOwner/.test(G), 'مرجع');

const gateFiles = [...srcs.keys()].filter((f) => /gate|guard/i.test(path.basename(f)));
const unlisted = [];
for (const gf of gateFiles) {
  const s = srcs.get(gf);
  const m = s.match(/module\.exports\s*=\s*\{([^}]*)\}/);
  if (!m) continue;
  const names = m[1].split(',').map((x) => x.trim().split(':')[0].trim()).filter((x) => /^[A-Za-z_$][\w$]*$/.test(x));
  for (const n of names) {
    const isFn = new RegExp('(function\\s+' + n + '\\s*\\(|' + n + '\\s*[:=]\\s*(async\\s*)?(\\(|function))').test(s);
    if (!isFn) continue;
    if (countCalls(n, gf) > 0) continue;
    const inside = (s.match(new RegExp('\\b' + n + '\\s*\\(', 'g')) || []).length;
    if (inside > 1) continue;
    if (n === 'defaultLockdownOn' || n === 'defaultIsLockOwner') continue;
    if (!KNOWN.some((k) => k[1] === n)) unlisted.push(path.basename(gf) + '.' + n);
  }
}
H.ok('٣) مفيش حارس ميت جديد بره القايمة', unlisted.length === 0, unlisted.join(' · ') || 'ok');

H.done();
