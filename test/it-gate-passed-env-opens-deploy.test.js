'use strict';
// test/it-gate-passed-env-opens-deploy.test.js — بند GATE-PASSED-ENV-OPENS-DEPLOY
// القياس: ops/deploy-guarded.sh بياخد GATE_PASSED=1 كبيان إن البوابة عدّت فبيتخطى scripts/predeploy-gate.sh.
// الصح: البوابة تتشغّل مهما كانت المتغيرات. التيست بيثبت العيب على الرأس (يفشل) وبينجح لما البوابة تبقى غير قابلة للتخطي.
// الطريقة: نسخة من السكربت الحقيقي في صندوق رملي بمسارات مطلقة معاد توجيهها — منطق البوابة نفسه مش متغيّر، ومفيش أي لمس لبرود.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const REAL = path.join(ROOT, 'ops', 'deploy-guarded.sh');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };

const src = fs.readFileSync(REAL, 'utf8');
ok(/if \[ "\$\{GATE_PASSED:-0\}" != "1" \]; then/.test(src), 'السكربت فيه فرع GATE_PASSED اللي بيتخطى البوابة', src.split('\n').filter((l) => /GATE_PASSED/.test(l)).join(' | '));

const SB = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-gate-'));
const DASH = path.join(SB, 'dash');
const PRIV = path.join(SB, 'private');
const TREE = path.join(DASH, 'hbuilds', 'current', 'nodejs');
for (const d of [path.join(SB, 'ops'), path.join(SB, 'scripts'), TREE, path.join(TREE, 'ops'), path.join(DASH, 'ops-data'), path.join(DASH, 'public_html'), path.join(PRIV, 'tools')]) fs.mkdirSync(d, { recursive: true });

let boxed = src.split('/home/u203575446/private-backups-diziel').join(PRIV)
  .split('/home/u203575446/domains/dashboard.diziel.app').join(DASH)
  .split('/home/u203575446/domains/test.diziel.app').join(path.join(SB, 'test'));
ok(!/\/home\/u203575446\//.test(boxed), 'مفيش مسار مطلق لبرود فضل في نسخة الصندوق الرملي', (boxed.match(/\/home\/u203575446\/[^\s"']*/g) || []).slice(0, 3));
fs.writeFileSync(path.join(SB, 'ops', 'deploy-guarded.sh'), boxed, { mode: 0o755 });
fs.writeFileSync(path.join(SB, 'ops', 'order-gate.sh'), '#!/bin/bash\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(path.join(SB, 'scripts', 'predeploy-gate.sh'), '#!/bin/bash\necho "GATE_SAYS_FAIL"\nexit 1\n', { mode: 0o755 });
fs.writeFileSync(path.join(PRIV, 'tools', 'restart-verified.sh'), '#!/bin/bash\necho restart-stub-ok\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(path.join(TREE, 'ops', 'db-backup-preflight.sh'), '#!/bin/bash\necho db-backup-stub\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(path.join(DASH, 'public_html', '.htaccess'), '# stub\n', { mode: 0o644 });
fs.writeFileSync(path.join(DASH, 'ops-data', 'startup.log'), 'boot 1\n');
fs.writeFileSync(path.join(PRIV, 'deploy.log'), '');
fs.writeFileSync(path.join(PRIV, 'spawn.log'), '');

// مستودع git في TREE على فرع release عند HEAD (شروط REF في السكربت)
const genv = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' });
const git = (...a) => execFileSync('git', a, { cwd: TREE, encoding: 'utf8', env: genv });
git('init', '-q', '-b', 'release');
fs.writeFileSync(path.join(TREE, 'package.json'), '{"name":"sandbox"}\n');
git('add', '-A'); git('commit', '-q', '-m', 'base');
const base = git('rev-parse', 'HEAD').trim();

const run = (extraEnv) => {
  const env = Object.assign({}, process.env, { DEPLOY_SOURCE_BRANCH: 'release', SKIP_RESTART: '1' }, extraEnv || {});
  if (!extraEnv || !('GATE_PASSED' in extraEnv)) delete env.GATE_PASSED;
  const r = spawnSync('bash', [path.join(SB, 'ops', 'deploy-guarded.sh'), base, '2'], { cwd: SB, encoding: 'utf8', env, timeout: 60000 });
  return { rc: r.status, out: String((r.stdout || '') + (r.stderr || '')) };
};

const r1 = run({});
ok(r1.rc === 1 && /DEPLOY_REFUSED_GATE_FAIL/.test(r1.out), 'من غير GATE_PASSED: بوابة فاشلة = رفض النشر', { rc: r1.rc, out: r1.out.slice(0, 300) });

const r2 = run({ GATE_PASSED: '1' });
ok(/DEPLOY_REFUSED_GATE_FAIL/.test(r2.out), 'GATE_PASSED=1 مايتخطاش بوابة فاشلة (العيب: بيتخطاها)', { rc: r2.rc, out: r2.out.slice(0, 300) });
const spawn = fs.readFileSync(path.join(PRIV, 'spawn.log'), 'utf8');
ok(!/restart=SKIPPED|db_backup:/.test(spawn), 'GATE_PASSED=1 ماوصلش لخطوات النشر بعد بوابة فاشلة', spawn.slice(0, 300));

try { fs.rmSync(SB, { recursive: true, force: true }); } catch (e) { }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
