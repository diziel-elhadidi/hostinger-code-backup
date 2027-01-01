'use strict';
// TIMEOUT-15S-FIXED-BUDGET (سلوك): ميزانية لكل ملف في بوابة التيست، مش رقم عام واحد.
// الفحص بينادي البوابة فعلاً بـ--dry-run ويقرا الميزانية اللي طلعت لكل ملف، وبيتأكد إن كل
// سطر في test/slow-tests.txt ليه سبب مكتوب (تعليق بيسمّي الملف) وإن الملف موجود.
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok TIMEOUT-15S-FIXED-BUDGET: ' + l); } else { fail++; console.log('x TIMEOUT-15S-FIXED-BUDGET: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

const txt = fs.readFileSync(path.join(ROOT, 'test', 'slow-tests.txt'), 'utf8');
const lines = txt.split('\n').filter((l) => l.trim() && !/^\s*#/.test(l));
ok('slow-tests.txt فيه سطور ميزانية', lines.length > 0);
lines.forEach((l) => {
  const [file, secs] = l.trim().split(/\s+/);
  ok('الملف موجود: ' + file, fs.existsSync(path.join(ROOT, 'test', file)), file);
  ok('ميزانية رقمية معقولة: ' + file, /^\d+$/.test(String(secs)) && +secs >= 1 && +secs <= 3600, secs);
  const reason = txt.split('\n').some((c) => /^\s*#/.test(c) && c.indexOf(file) > -1);
  ok('سبب مكتوب لكل حد: ' + file, reason, 'مفيش تعليق بيسمّي الملف');
});

const dry = (only) => {
  const r = cp.spawnSync('bash', ['ops/test-gate.sh', '--dry-run', '--budget', '60', '--only', only], { cwd: ROOT, encoding: 'utf8', timeout: 110000 });
  const map = {};
  String(r.stdout || '').split('\n').forEach((line) => { const m = line.match(/^BUDGET\t(\S+)\t(\d+)$/); if (m) map[m[1]] = +m[2]; });
  return map;
};
const m1 = dry('regression.js,portal-cold-boot.test.js,receipt-lang-behavior.test.cjs');
ok('البوابة بتحسب الميزانية لكل ملف (dry-run)', Object.keys(m1).length === 3, JSON.stringify(m1));
ok('ملف في slow-tests.txt بياخد ميزانيته (regression.js 420)', m1['regression.js'] === 420, m1['regression.js']);
ok('portal-cold-boot ليه حد 45 مش 15', m1['portal-cold-boot.test.js'] === 45, m1['portal-cold-boot.test.js']);
ok('ملف عادي بياخد الافتراضي 60', m1['receipt-lang-behavior.test.cjs'] === 60, m1['receipt-lang-behavior.test.cjs']);

console.log('TIMEOUT-15S-FIXED-BUDGET: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
