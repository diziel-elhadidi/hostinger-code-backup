'use strict';
// test/sheet-guard-onprod.test.js — 2026-12-27 (أمر-٤٩٠)
//   «على برود» مايتعدّش مقفول: الدليل لازم يسمّي كوميت، والكوميت لازم يكون جوه الـsha اللي على برود
//   (git merge-base --is-ancestor). بلا كوميت · كوميت مش في برود · كوميت في برود — تلات حالات.
// التشغيل: node test/sheet-guard-onprod.test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
  else { pass++; console.log('ok ' + l); }
};

const REPO = path.join(__dirname, '..');
const GUARD = path.join(REPO, 'tools', 'sheet-guard', 'guard.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-sg-onprod-'));

// مستودع git صغير: commit A (برود) ثم commit B (بعده)
const git = path.join(tmp, 'repo');
fs.mkdirSync(git, { recursive: true });
const run = (args, cwd) => spawnSync('git', args, { cwd: cwd || git, encoding: 'utf8' });
run(['init', '-q']);
run(['config', 'user.email', 't@t.t']);
run(['config', 'user.name', 't']);
fs.writeFileSync(path.join(git, 'a.txt'), 'a\n');
run(['add', 'a.txt']);
run(['commit', '-q', '-m', 'A']);
const shaA = run(['rev-parse', 'HEAD']).stdout.trim();
fs.writeFileSync(path.join(git, 'b.txt'), 'b\n');
run(['add', 'b.txt']);
run(['commit', '-q', '-m', 'B']);
const shaB = run(['rev-parse', 'HEAD']).stdout.trim();
ok(/^[0-9a-f]{40}$/.test(shaA) && /^[0-9a-f]{40}$/.test(shaB) && shaA !== shaB, 'مستودع تجريبي فيه كوميتين', { a: shaA.slice(0, 8), b: shaB.slice(0, 8) });

const fake = path.join(tmp, 'fake');
fs.mkdirSync(path.join(fake, 'test'), { recursive: true });
fs.writeFileSync(path.join(fake, 'server.js'), "'use strict';\n");

const rows = (ev) => [{ id: 'P-1', name: 'صف على برود', status: 'على برود', evidence: ev, lastMove: '' }];
const snap = (ev, name) => {
  const p = path.join(tmp, name + '.json');
  fs.writeFileSync(p, JSON.stringify({ spreadsheet_id: 't', tab: 'بنود الكود', rows: rows(ev) }));
  return p;
};
const guard = (snapPath, outName) => {
  const out = path.join(tmp, outName + '.json');
  const r = spawnSync(process.execPath, [GUARD, '--from-json', snapPath, '--repo', fake, '--json', '--out', out, '--prod-sha', shaA, '--git-repo', git], { cwd: fake, encoding: 'utf8', timeout: 60000, env: { ...process.env, GATE_REPO: git, NODE_ENV: 'test' } });
  let rep = {};
  try { rep = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) {}
  return { rc: r.status, rep, stderr: r.stderr };
};
const codes = (rep) => ((rep.failures || [])[0] || {}).reasons ? rep.failures[0].reasons.map((x) => x.code) : [];

const g1 = guard(snap('اتعمل على ' + shaA + ' — ملفات: server.js', 'ok'), 'ok');
ok(g1.rep.counts && g1.rep.counts.rows === 1, 'الصف اتقرا', g1.rep.counts);
ok(!codes(g1.rep).includes('commit_not_in_prod') && !codes(g1.rep).includes('no_commit_ref'), 'كوميت جوه برود → مفيش رفض كوميت', codes(g1.rep));

const g2 = guard(snap('اتعمل على ' + shaB + ' — ملفات: server.js', 'bad'), 'bad');
ok(codes(g2.rep).includes('commit_not_in_prod'), 'كوميت بعد برود → commit_not_in_prod', codes(g2.rep));

const g3 = guard(snap('server.js:1883 + meta.js — الصفحة بتفتح', 'nocommit'), 'nocommit');
ok(codes(g3.rep).includes('no_commit_ref'), 'دليل بلا كوميت → no_commit_ref', codes(g3.rep));

console.log('تيستات «على برود»: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
