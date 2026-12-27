'use strict';
// INTEG-HEAD-MOVES-DIRECT — كوميتات بتدخل على فرع integ/* من غير ما تعدي على فرع شغل
// (deploy/* · claude/* · instinct/*)، فرأس integ بيتحرك بعد رأس التيستات.
// الإصلاح: ops/integ-direct-commit-check.sh — بيكشف ويبلّغ عدد الكوميتات المباشرة.
// السلوك المقاس على مستودعين مصطنعين: واحد فيه كوميت مباشر (لازم count=1)،
// وواحد كل كوميتاته جاية من deploy/* (لازم direct_commits=0).
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

const script = path.join(__dirname, '..', 'ops', 'integ-direct-commit-check.sh');
ok(fs.existsSync(script), 'INTEG-HEAD-MOVES-DIRECT · سكربت الحارس ops/integ-direct-commit-check.sh موجود');
if (fs.existsSync(script)) {
  const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 'it', GIT_AUTHOR_EMAIL: 'it@test', GIT_COMMITTER_NAME: 'it', GIT_COMMITTER_EMAIL: 'it@test' });
  const run = (direct) => {
    const d = fs.mkdtempSync('/tmp/it-integ-');
    const g = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8', env });
    g('init', '-q', '-b', 'integ/test');
    fs.writeFileSync(path.join(d, 'a.txt'), '1'); g('add', '-A'); g('commit', '-qm', 'base');
    g('checkout', '-qb', 'deploy/work'); fs.writeFileSync(path.join(d, 'b.txt'), '1'); g('add', '-A'); g('commit', '-qm', 'from work branch');
    g('checkout', '-q', 'integ/test'); g('merge', '-q', '--no-ff', '-m', 'merge deploy/work', 'deploy/work');
    if (direct) { fs.writeFileSync(path.join(d, 'c.txt'), '1'); g('add', '-A'); g('commit', '-qm', 'direct on integ'); }
    const out = execFileSync('bash', [script, '--days', '7'], { cwd: d, encoding: 'utf8', env: Object.assign({}, env, { REPO: d }) });
    try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { }
    return out;
  };
  try {
    const withDirect = run(true);
    ok(/count=1\b/.test(withDirect), 'INTEG-HEAD-MOVES-DIRECT · الحارس بيكشف كوميت مباشر واحد على integ', withDirect.trim());
    const clean = run(false);
    ok(/direct_commits=0/.test(clean), 'INTEG-HEAD-MOVES-DIRECT · مستودع كله جاي من deploy/* → صفر كوميتات مباشرة', clean.trim());
  } catch (e) { ok(false, 'INTEG-HEAD-MOVES-DIRECT · الحارس بيشتغل على مستودع مصطنع', String((e && (e.stdout || e.message)) || e).slice(0, 300)); }
}
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
