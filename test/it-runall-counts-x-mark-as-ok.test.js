'use strict';
// RUNALL-COUNTS-X-MARK-AS-OK — run-all.js كان بيحسب الحالة من كود الخروج بس
// (status = r.status === 0 ? 'OK'), فالتيست اللي بيطبع ✗ ويخرج 0 كان بيتسجل OK
// وscripts/predeploy-gate.sh بياخد rc فيورّث نفس العمى.
// السلوك المقاس: دالة القرار اللي run-all بيستخدمها (test/_marks.js → summarize).
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

let M = null;
try { M = require('./_marks'); } catch (e) { M = null; }
ok(!!M && typeof M.summarize === 'function', 'RUNALL-COUNTS-X-MARK-AS-OK · test/_marks.js فيه دالة القرار summarize');
if (M && typeof M.summarize === 'function') {
  const s1 = M.summarize('✓ أ\n✗ ب\n', 0);
  ok(s1.status === 'FAIL', 'RUNALL-COUNTS-X-MARK-AS-OK · تيست طبع ✗ وخرج 0 → FAIL', JSON.stringify(s1));
  const s2 = M.summarize('✓ أ\n✓ ب\n', 0);
  ok(s2.status === 'OK', 'RUNALL-COUNTS-X-MARK-AS-OK · كله ✓ وخرج 0 → OK', JSON.stringify(s2));
  const s3 = M.summarize('ok a\nx  b\n', 0);
  ok(s3.status === 'FAIL', 'RUNALL-COUNTS-X-MARK-AS-OK · علامة فشل إنجليزية (x) وخرج 0 → FAIL', JSON.stringify(s3));
  const s4 = M.summarize('✓ أ\n', 1);
  ok(s4.status === 'FAIL', 'RUNALL-COUNTS-X-MARK-AS-OK · خرج 1 → FAIL', JSON.stringify(s4));
}
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
