#!/usr/bin/env node
// test/gate-refuses-wrong-sha.test.js — أمر-٢٣٤ (٢٣ ديسمبر ٢٠٢٦)
// البوابة كانت بتقيس مستودعًا غير اللي بينشر (REPO=src-publish على 74ceb19f) وكانت «تعدّي»،
// والإثبات كان بيتقرا من ملف موجود مش من ران. التيست ده بيثبت إن الحالتين مرفوضتين.
// بيشتغل كوحدة: نسخة مؤقتة من السكربت + مستودعات git مؤقتة. مش بيشغّل التطبيق ولا الـsuite.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
let ok = 0, bad = 0;
function T(name, cond, detail) {
  if (cond) { ok++; console.log('✓ ' + name); }
  else { bad++; console.log('✗ ' + name + (detail ? ' — ' + detail : '')); }
}
const sh = (cmd, args, opts) => spawnSync(cmd, args, Object.assign({ encoding: 'utf8' }, opts || {}));

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gate234-'));
function mkRepo(dir, tag) {
  fs.mkdirSync(dir, { recursive: true });
  const g = (a) => sh('git', ['-C', dir].concat(a));
  g(['init', '-q']);
  g(['config', 'user.email', 'gate@test.local']);
  g(['config', 'user.name', 'gate']);
  // محتوى مختلف لكل مستودع: كوميتين بنفس المحتوى ونفس الثانية بيدّوا نفس الـsha
  fs.writeFileSync(path.join(dir, 'server.js'), '// tree ' + tag + '\n');
  g(['add', '-A']);
  const c = g(['commit', '-qm', 'x ' + tag]);
  if (c.status !== 0) throw new Error('git commit failed: ' + c.stderr);
  return g(['rev-parse', 'HEAD']).stdout.trim();
}
function commitAll(dir, msg) {
  const g = (a) => sh('git', ['-C', dir].concat(a));
  g(['add', '-A']);
  g(['commit', '-qm', msg]);
  return g(['rev-parse', 'HEAD']).stdout.trim();
}

const A = path.join(TMP, 'tree-a');
const B = path.join(TMP, 'tree-b');
mkRepo(A, 'a');
const shaB = mkRepo(B, 'b');
fs.mkdirSync(path.join(A, 'scripts'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'scripts/predeploy-gate.sh'), path.join(A, 'scripts/predeploy-gate.sh'));
const shaA = commitAll(A, 'add gate script');   // عشان الشجرة تبقى نضيفة والسكربت متعقّب
const PG = path.join(A, 'scripts/predeploy-gate.sh');
const runGuard = (repo, extraEnv) =>
  sh('bash', [PG, '--guard-only'], { env: Object.assign({}, process.env, { REPO: repo }, extraEnv || {}) });

// ── الحاجز في scripts/predeploy-gate.sh ──────────────────────────────────────
let r = runGuard(B);
T('١) REPO على sha تاني ⇒ رفض exit 2 + GATE_REFUSED_REPO_MISMATCH',
  r.status === 2 && /GATE_REFUSED_REPO_MISMATCH/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));

fs.writeFileSync(path.join(A, 'server.js'), '// تعديل غير محفوظ\n');
r = runGuard(A);
T('٢) شجرة فيها تعديل غير محفوظ ⇒ رفض exit 2 + GATE_REFUSED_DIRTY_TREE',
  r.status === 2 && /GATE_REFUSED_DIRTY_TREE/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));

sh('git', ['-C', A, 'checkout', '--', 'server.js']);
fs.mkdirSync(path.join(A, 'node_modules'), { recursive: true });
fs.writeFileSync(path.join(A, 'node_modules/x.js'), '1\n');
r = runGuard(A);
T('٣) الشجرة الصح (و?? node_modules مستثنى) ⇒ عدّى exit 0 + GATE_GUARD_OK',
  r.status === 0 && /GATE_GUARD_OK/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));

r = sh('bash', [PG, '--guard-only'], { env: Object.assign({}, process.env, { REPO: A, GATE_WANT_SHA: shaB }) });
T('٤) sha هدف مفروض مختلف عن REPO ⇒ رفض exit 2',
  r.status === 2 && /GATE_REFUSED_REPO_MISMATCH/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));

// ── الإثبات: ops/gate-proof.sh verify ───────────────────────────────────────
const PROOF_DIR = path.join(TMP, 'proof');
fs.mkdirSync(PROOF_DIR, { recursive: true });
const GP = path.join(ROOT, 'ops/gate-proof.sh');
function canon(o) {
  if (Array.isArray(o)) return '[' + o.map(canon).join(',') + ']';
  if (o && typeof o === 'object') return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}';
  return JSON.stringify(o);
}
function isoAgo(hours) {
  const d = new Date(Date.now() - hours * 3600 * 1000);
  return d.toISOString().replace(/\.\d+Z$/, 'Z');
}
function writeProof(file, over) {
  const body = Object.assign({
    sha: shaA, head: shaA, tree: A, porcelain_before: 1, porcelain_after: 1,
    budget_seconds: 60,
    known_fails_sha256: 'a'.repeat(64), timeout_class_sha256: 'b'.repeat(64), env_unmeasurable_sha256: 'c'.repeat(64),
    known_fails_path: 'test/known-fails.txt', timeout_class_path: 'test/timeout-class.txt',
    env_unmeasurable_path: 'test/env-unmeasurable.txt',
    started_at: isoAgo(0.2), finished_at: isoAgo(0.1), result: 'pass',
    files: [{ file: 'x.test.js', status: 'PASS', seconds: '1', pass_fail: '3/0' }],
    partial: false, new_dirty: [],
  }, over || {});
  body.self_sha256 = crypto.createHash('sha256').update(Buffer.from(canon(body), 'utf8')).digest('hex');
  fs.writeFileSync(file, JSON.stringify(body, null, 1, ) + '\n');
  return body;
}
const verify = (proofFile, want, maxh, tree) =>
  sh('bash', [GP, 'verify', want, String(maxh)].concat(tree ? [tree] : []),
    { env: Object.assign({}, process.env, { GATE_PROOF_FILE: proofFile }) });

r = verify(path.join(PROOF_DIR, 'nope.json'), shaA, 6);
T('٥) من غير إثبات ⇒ رفض exit 1 + GATE_PROOF_MISSING',
  r.status === 1 && /GATE_PROOF_MISSING/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));

const staleFile = path.join(PROOF_DIR, 'stale.json');
writeProof(staleFile, { started_at: isoAgo(11), finished_at: isoAgo(10) });
r = verify(staleFile, shaA, 6);
T('٦) إثبات قديم (١٠ ساعات > ٦) ⇒ رفض exit 1 + GATE_PROOF_STALE',
  r.status === 1 && /GATE_PROOF_STALE/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));

const wrongShaFile = path.join(PROOF_DIR, 'wrongsha.json');
writeProof(wrongShaFile, { sha: shaB, head: shaB });
r = verify(wrongShaFile, shaA, 6);
T('٧) إثبات sha مختلف ⇒ رفض exit 1 + GATE_PROOF_SHA_MISMATCH',
  r.status === 1 && /GATE_PROOF_SHA_MISMATCH/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));

const tamperFile = path.join(PROOF_DIR, 'tamper.json');
writeProof(tamperFile, {});
(() => { const d = JSON.parse(fs.readFileSync(tamperFile, 'utf8')); d.files[0].status = 'FAIL'; fs.writeFileSync(tamperFile, JSON.stringify(d, null, 1) + '\n'); })();
r = verify(tamperFile, shaA, 6);
T('٨) إثبات متعدل بالإيد ⇒ رفض exit 1 + GATE_PROOF_TAMPERED',
  r.status === 1 && /GATE_PROOF_TAMPERED/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));

const cleanFile = path.join(PROOF_DIR, 'clean.json');
writeProof(cleanFile, {});
fs.writeFileSync(path.join(A, 'server.js'), '// متسخ\n');
r = verify(cleanFile, shaA, 6, A);
T('٩) إثبات سليم على شجرة متسخة ⇒ رفض exit 1',
  r.status === 1 && /GATE_PROOF_TREE_DIRTY|GATE_PROOF_TREE_SHA_MISMATCH/.test(r.stdout || ''),
  'rc=' + r.status + ' out=' + String(r.stdout || '').slice(0, 160));
sh('git', ['-C', A, 'checkout', '--', 'server.js']);

// ── deploy-guarded.sh: مفيش متغيّر بيئة بيفتح النشر ─────────────────────────
const DG = path.join(ROOT, 'ops/deploy-guarded.sh');
const fakeLog = path.join(TMP, 'deploy.log');
for (const v of ['GATE_PASSED', 'GATE_ALLOW_PARTIAL', 'GATE_PROOF_FILE']) {
  const env = Object.assign({}, process.env, { DEPLOY_LOG: fakeLog });
  env[v] = '1';
  const d = sh('bash', [DG, shaA], { env });
  T('١٠) ' + v + '=1 على deploy-guarded ⇒ رفض exit 1 + DEPLOY_REFUSED_ENV_BYPASS',
    d.status === 1 && /DEPLOY_REFUSED_ENV_BYPASS/.test(d.stdout || '') && new RegExp('var=' + v).test(d.stdout || ''),
    'rc=' + d.status + ' out=' + String(d.stdout || '').slice(0, 160));
}

console.log('\n' + ok + ' ✓  ' + bad + ' ✗');
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
process.exit(bad ? 1 : 0);
