'use strict';
// ops-textfix-empty-stdin: أداة الشيت كانت بترمي SyntaxError عند التحميل بمدخل فاضي.
// الفحص بيقيس السلوك: مدخل ⇒ مخرج وكود خروج. مش شكل الكود.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'ops', 'textfix.js');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };
function run(input) {
  return spawnSync(process.execPath, [SCRIPT], { input: input, encoding: 'utf8', timeout: 20000, cwd: ROOT });
}
try { fs.unlinkSync('/tmp/textfix-report.json'); } catch (e) {}

// ١) مدخل فاضي: مفيش انفجار، تقرير فاضي، كود خروج ٠
const empty = run('');
ok(empty.status === 0, 'مدخل فاضي ⇒ كود خروج ٠', empty.status);
ok(!/SyntaxError/.test(String(empty.stderr || '')), 'مدخل فاضي ⇒ مفيش SyntaxError', String(empty.stderr || '').slice(0, 120));
ok(/APPLIED=0/.test(String(empty.stdout || '')), 'مدخل فاضي ⇒ APPLIED=0', String(empty.stdout || '').slice(0, 80));
let rep = null;
try { rep = JSON.parse(fs.readFileSync('/tmp/textfix-report.json', 'utf8')); } catch (e) {}
ok(rep && Array.isArray(rep.applied) && rep.applied.length === 0, 'مدخل فاضي ⇒ تقرير فاضي مكتوب', rep && Object.keys(rep));

// ٢) JSON غير صالح: مفيش انفجار، كود خروج ٢
const bad = run('{not json');
ok(bad.status === 2, 'JSON غير صالح ⇒ كود خروج ٢ (مش انفجار)', bad.status);
ok(!/SyntaxError/.test(String(bad.stderr || '')), 'JSON غير صالح ⇒ مفيش SyntaxError في stderr', String(bad.stderr || '').slice(0, 120));

// ٣) مدخل سليم لعنصر مش موجود: الشغل القديم لسه شغال
const real = run(JSON.stringify([{ file: 'ops/no-such-file.js', line: 1, old: 'x', new: 'y' }]));
ok(real.status === 0 && /MISMATCH=1/.test(String(real.stdout || '')), 'مدخل سليم ⇒ الشغل القديم لسه شغال (MISMATCH=1)', String(real.stdout || '').trim().slice(0, 80));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
