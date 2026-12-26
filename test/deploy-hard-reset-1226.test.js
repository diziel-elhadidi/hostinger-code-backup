'use strict';
// ============================================================================
// test/deploy-hard-reset-1226.test.js — قرار محمد 263318277 (٢٦ ديسمبر ٢٠٢٦):
//   النشر يبقى `git reset --hard "$TARGET"` مش `git checkout -f "$TARGET" -- .`،
//   مع ضمان إن ملفات غير متتبَّعة مابتتمسحش (reset --hard مابيشيلش untracked — الحذر: ممنوع git clean).
//   node test/deploy-hard-reset-1226.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const P = path.join(__dirname, '..', 'ops-tools', 'deploy.sh');
const src = fs.readFileSync(P, 'utf8');

ok(/g reset --hard "\$TARGET"/.test(src), 'النشر بيستخدم reset --hard على الكوميت الهدف');
ok(!/checkout -f "\$TARGET" -- \./.test(src), 'مفيش checkout -f "$TARGET" -- . في مسار النشر');
ok(!/\bgit clean\b|\bg clean\b/.test(src), 'مفيش git clean في سكربت النشر (untracked ما بتتمسحش)');

// الإثبات إن reset --hard هو اللي بيحصل فعلًا: نعمل ريبو مؤقت فيه ملف متعقّب وملف غير متعقّب،
// ونشغّل نفس الأمر، ونتأكد إن المتعقّب رجع للكوميت والغير متعقّب لسه موجود.
const cp = require('node:child_process');
const os = require('node:os');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-hardreset-'));
const run = (a) => cp.execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
run(['init', '-q']);
run(['config', 'user.email', 't@t']);
run(['config', 'user.name', 't']);
fs.writeFileSync(path.join(dir, 'tracked.txt'), 'v1');
fs.writeFileSync(path.join(dir, 'stray.txt'), 'untracked');
run(['add', 'tracked.txt']);
run(['commit', '-qm', 'one']);
const C1 = run(['rev-parse', 'HEAD']).trim();
fs.writeFileSync(path.join(dir, 'tracked.txt'), 'v2-modified');
fs.writeFileSync(path.join(dir, 'tracked.txt'), 'v2-committed');
run(['commit', '-qam', 'two']);
run(['reset', '--hard', C1]);
ok(fs.readFileSync(path.join(dir, 'tracked.txt'), 'utf8') === 'v1', 'reset --hard رجّع الملف المتعقّب لمحتوى الكوميت');
ok(fs.existsSync(path.join(dir, 'stray.txt')), 'reset --hard ساب الملف غير المتعقّب مكانه');
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }

console.log('\nDEPLOY-HARD-RESET: ' + (fail ? 'FAILED ' + fail : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
