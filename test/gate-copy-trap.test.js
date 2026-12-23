'use strict';
// ============================================================================
// GATE-TRAP-1223 — نسخة الفحص ما تفضلش على السيرفر
// العيب: scripts/predeploy-gate.sh كان بيعمل gate-<timestamp> جوه test.diziel.app
// وبيشيله في آخر السكربت بس — يعني كل خروج غير ناجح (exit 1/2/124) كان بيسيب النسخة.
// النتيجة على السيرفر: ٢٥ مجلد ≈ ٢٠ جيجا. الإصلاح: trap على EXIT بيمسحها،
// إلا لو KEEP_GATE_COPY=1.
//   node test/gate-copy-trap.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-trap-'));
const REPO = path.join(T, 'repo'), TESTROOT = path.join(T, 'testroot'), BACKUPS = path.join(T, 'backups');
for (const d of [REPO, TESTROOT, BACKUPS]) fs.mkdirSync(d, { recursive: true });

// مستودع صغير: الـHEAD بتاعه هو sha الهدف
cp.execSync('git init -q && git config user.email t@t && git config user.name t', { cwd: REPO });
fs.mkdirSync(path.join(REPO, 'scripts'), { recursive: true });
fs.mkdirSync(path.join(REPO, 'test'), { recursive: true });
const STEP1 = path.join(REPO, 'scripts', 'i18n-logic-values.js');
const STEP2 = path.join(REPO, 'test', 'run-all.js');
fs.writeFileSync(STEP1, 'console.log("OK step1");process.exit(0);');
fs.writeFileSync(STEP2, 'console.log("OK step2");process.exit(0);');
fs.writeFileSync(path.join(REPO, 'README.md'), 'x\n');
cp.execSync('git add -A && git commit -qm init', { cwd: REPO });
const SHA = cp.execSync('git rev-parse HEAD', { cwd: REPO }).toString().trim();
// نسخة احتياطية سليمة (خطوة ٤ في البوابة)
fs.writeFileSync(path.join(BACKUPS, 'b.db'), '');
cp.execSync("sqlite3 '" + path.join(BACKUPS, 'b.db') + "' 'CREATE TABLE t(a);'");

const SCRIPT = path.join(ROOT, 'scripts', 'predeploy-gate.sh');
const runs = () => fs.readdirSync(TESTROOT).filter((n) => n.startsWith('gate-'));

function run(extraEnv) {
  const r = cp.spawnSync('bash', [SCRIPT], {
    cwd: REPO,
    env: Object.assign({}, process.env, { REPO, GATE_TESTROOT: TESTROOT, GATE_BACKUPS: BACKUPS, GATE_WANT_SHA: SHA }, extraEnv || {}),
    encoding: 'utf8',
  });
  return { rc: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ١) تشغيل ناجح ⇒ مفيش نسخة
let a = run();
ok(a.rc === 0, '١) تشغيل ناجح بيرجع ٠', 'rc=' + a.rc + ' ' + a.out.slice(-200));
ok(runs().length === 0, '٢) بعد النجاح: مفيش مجلد gate-* فاضل', runs().join(','));

// ٢) تشغيل فاشل (خطوة بترجع ١) ⇒ مفيش نسخة
fs.writeFileSync(STEP2, 'console.log("FAIL step2");process.exit(1);');
cp.execSync('git add -A && git commit -qm fail', { cwd: REPO });
const SHA2 = cp.execSync('git rev-parse HEAD', { cwd: REPO }).toString().trim();
let b = run({ GATE_WANT_SHA: SHA2 });
ok(b.rc === 1, '٣) تشغيل فاشل بيرجع ١', 'rc=' + b.rc);
ok(runs().length === 0, '٤) بعد الفشل: مفيش مجلد gate-* فاضل', runs().join(','));

// ٣) KEEP_GATE_COPY=1 ⇒ النسخة بتفضل (للتشخيص)
let c = run({ GATE_WANT_SHA: SHA2, KEEP_GATE_COPY: '1' });
const kept = runs();
ok(c.rc === 1 && kept.length === 1, '٥) KEEP_GATE_COPY=1 بيسيب نسخة واحدة', 'rc=' + c.rc + ' kept=' + kept.join(','));
for (const n of kept) fs.rmSync(path.join(TESTROOT, n), { recursive: true, force: true });

// ٤) بوابة مرفوضة قبل النسخ (شجرة متسخة) ⇒ مفيش نسخة أصلًا
fs.writeFileSync(path.join(REPO, 'dirty.txt'), 'x');
let d = run({ GATE_WANT_SHA: SHA2 });
ok(d.rc === 2 && runs().length === 0, '٦) شجرة متسخة: رفض ٢ ومفيش نسخة', 'rc=' + d.rc);
fs.rmSync(path.join(REPO, 'dirty.txt'));

fs.rmSync(T, { recursive: true, force: true });
console.log((fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
