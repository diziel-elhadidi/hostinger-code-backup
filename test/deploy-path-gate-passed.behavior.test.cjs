'use strict';
// DEPLOY-PATH-SENDS-GATE-PASSED — مسار النشر: النداء لـdeploy-guarded.sh مايبعتش GATE_PASSED،
// وفشل النداء لازم يوقف السكربت (مش يطبع DEPLOYED ويكمل بنجاح).
// العيب: كان `GATE_PASSED=1 bash deploy-guarded.sh ...` والفحص `|| { ...; exit 1; }` **جوّه كومنت**،
// وبعد أمر-٢٣٤ البوابة بترفض GATE_PASSED بالاسم ⇒ نشر فاشل بيطبع DEPLOYED.
// القياس: بناخد بلوك النشر من الملف الحقيقي ونشغّله بـstubs (بوابة بترفض، سكربت نسخة ناجح، git وهمي).
//   node test/deploy-path-gate-passed.behavior.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'predeploy-gate.sh'), 'utf8');

// بلوك النشر من الملف نفسه
const startI = SRC.indexOf('if [ $DEPLOY -eq 1 ]; then');
let block = '';
if (startI >= 0) {
  const endI = SRC.indexOf('\nexit 0', startI);
  block = SRC.slice(startI, endI > 0 ? endI : SRC.length);
}
ok(block.length > 0, 'DEPLOY-PATH: بلوك النشر موجود في scripts/predeploy-gate.sh', startI);

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'deploypath-'));
const REPO = path.join(TMP, 'repo');
const GATE_ROOT = path.join(TMP, 'gate');
const BIN = path.join(TMP, 'bin');
fs.mkdirSync(path.join(REPO, 'ops'), { recursive: true });
fs.mkdirSync(path.join(GATE_ROOT, 'ops'), { recursive: true });
fs.mkdirSync(BIN, { recursive: true });
// بوابة بترفض + تسجّل المتغيّرات اللي وصلتها
fs.writeFileSync(path.join(REPO, 'ops', 'deploy-guarded.sh'),
  '#!/bin/bash\nenv | grep -E "^(GATE_PASSED|GATE_BYPASS)=" > "' + path.join(TMP, 'seen.env') + '" || true\necho "DEPLOY_REFUSED_ENV_BYPASS var=GATE_PASSED"\nexit 1\n', { mode: 0o755 });
fs.writeFileSync(path.join(GATE_ROOT, 'ops', 'predeploy-snapshot.sh'), '#!/bin/bash\necho snapshot-ok\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(path.join(BIN, 'git'), '#!/bin/bash\necho abc1234\nexit 0\n', { mode: 0o755 });

function runBlock() {
  const script = 'DEPLOY=1\nREPO=' + JSON.stringify(REPO) + '\nGATE_ROOT=' + JSON.stringify(GATE_ROOT) + '\n' + block + '\nexit 0\n';
  const f = path.join(TMP, 'block.sh');
  fs.writeFileSync(f, script);
  const r = spawnSync('bash', [f], { encoding: 'utf8', timeout: 20000, env: Object.assign({}, process.env, { PATH: BIN + ':' + process.env.PATH }) });
  let seen = '';
  try { seen = fs.readFileSync(path.join(TMP, 'seen.env'), 'utf8'); } catch (e) { seen = ''; }
  try { fs.rmSync(path.join(TMP, 'seen.env'), { force: true }); } catch (e) { }
  return { code: r.status, out: String(r.stdout || '') + String(r.stderr || ''), seen };
}

try {
  const r = runBlock();
  ok(!/GATE_PASSED=/.test(r.seen), 'DEPLOY-PATH: النداء مابيبعتش GATE_PASSED للبوابة', { seen: r.seen });
  ok(r.code !== 0, 'DEPLOY-PATH: البوابة رفضت ⇒ السكربت بيخرج بفشل', { code: r.code });
  ok(!/^DEPLOYED /m.test(r.out), 'DEPLOY-PATH: مفيش «DEPLOYED» بعد نشر فاشل', { out: r.out.slice(-200) });
} catch (e) { ok(false, 'DEPLOY-PATH: السيناريو بيشتغل', (e && e.message) || String(e)); }
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { }

console.log('\n' + (fail ? '✗' : '✓') + ' DEPLOY-PATH-SENDS-GATE-PASSED: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
