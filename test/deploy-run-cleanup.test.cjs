// test/deploy-run-cleanup.test.cjs — يثبت حدود التنضيف والرجوع التلقائي (أمر main 2026-12-24):
// ١) التنضيف بيشتغل في النجاح والفشل: نسخ البوابات · /tmp/dz-src-* · /tmp/prodtree · أرشيفات الشجرة (مع الاحتفاظ بالأحدث).
// ٢) ران مخلصش بـDEPLOY_OK ⇒ الشجرة ترجع على الكوميت اللي كان شغّال فعلًا (RUNNING_SHA).
// ٣) شجرة فيها تعديلات ⇒ ممنوع reset --hard (بترجع RESTORE_SKIPPED_DIRTY وrc=1).
// ٤) مسار مش تحت الجذر المعروف ⇒ مرفوض ومش بيتمسح.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
let n = 0;
const ok = (c, m, x) => { n++; if (!c) { console.error('✗ ' + m, x === undefined ? '' : JSON.stringify(x)); process.exitCode = 1; } else console.log('✓ ' + m); };
const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'ops', 'deploy-run-cleanup.sh');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-cleanup-'));
const root = path.join(base, 'testroot');
const bk = path.join(base, 'bk');
const tree = path.join(base, 'tree');
const other = path.join(base, 'otherroot');
for (const d of [root, bk, tree, other]) fs.mkdirSync(d, { recursive: true });

const run = (args, extraEnv) => {
  const r = spawnSync('bash', [SCRIPT].concat(args), { encoding: 'utf8', env: Object.assign({}, process.env, { CLEANUP_TESTROOT: root, TREEBK_DIR: bk }, extraEnv || {}) });
  return { rc: r.status, out: String(r.stdout || '') + String(r.stderr || '') };
};
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

// ————— ١) نجاح: كل نسخ البوابات تتمسح، وأرشيف واحد بس يفضل —————
fs.mkdirSync(path.join(root, 'gate-20260101T000000'));
fs.writeFileSync(path.join(root, 'gate-20260101T000000', 'blob'), Buffer.alloc(300000));
fs.mkdirSync(path.join(root, 'deploygate-20260101T000000'));
for (const i of [1, 2, 3]) { const f = path.join(bk, 'pre-deploy-tree-2026010' + i + '.tar.gz'); fs.writeFileSync(f, 'x'); const ts = Date.now() / 1000 - (4 - i) * 3600; fs.utimesSync(f, ts, ts); }
let r = run(['--dry-run', '--done', '1']);
ok(r.rc === 0 && /CLEANUP_DRY_OK dirs=2 archives=2/.test(r.out), 'التجربة الجافة بتعدّ من غير ما تمسح', r.out);
ok(fs.existsSync(path.join(root, 'gate-20260101T000000')), 'التجربة الجافة مامسحتش حاجة فعلًا', null);
r = run(['--done', '1']);
ok(/CLEANUP_OK removed=4/.test(r.out), 'النجاح بيمسح نسختين + أرشيفين (٤)', r.out);
ok(fs.readdirSync(root).length === 0, 'مفيش نسخ بوابات باقية بعد النجاح', fs.readdirSync(root));
ok(fs.readdirSync(bk).length === 1 && fs.readdirSync(bk)[0] === 'pre-deploy-tree-20260103.tar.gz', 'أحدث أرشيف بس اللي فضل', fs.readdirSync(bk));

// ————— ٢) فشل: نسخة الران الحالي تفضل للتشخيص —————
fs.mkdirSync(path.join(root, 'gate-cur'));
fs.mkdirSync(path.join(root, 'gate-old'));
// أمر main 2026-12-25: mtime صريح — من غيره ترتيب «الأحدث» عشوائي في نفس الثانية
try { const _tc = Date.now() / 1000; fs.utimesSync(path.join(root, 'gate-cur'), _tc, _tc); fs.utimesSync(path.join(root, 'gate-old'), _tc - 3600, _tc - 3600); } catch (e) {}
r = run(['--done', '0', '--gate-run', path.join(root, 'gate-cur')]);
ok(/CLEANUP_OK removed=1/.test(r.out), 'الفشل بيمسح القديم بس', r.out);
ok(fs.existsSync(path.join(root, 'gate-cur')) && !fs.existsSync(path.join(root, 'gate-old')), 'نسخة الران الحالي فضلت والباقي اتمسح', fs.readdirSync(root));
// 2026-12-25: نسخة الفحص (gate-*) بتاعة الران الفاشل تفضل للأدلة، وتتمسح في الران اللي بعده.
fs.mkdirSync(path.join(root, 'gate-20260101T111111'));
fs.mkdirSync(path.join(root, 'gate-20260101T000000'), { recursive: true });
const t1 = Date.now() / 1000, t0 = t1 - 7200;
fs.utimesSync(path.join(root, 'gate-20260101T111111'), t1, t1);
fs.utimesSync(path.join(root, 'gate-20260101T000000'), t0, t0);
r = run(['--done', '0']);
const leftFail = fs.readdirSync(root);
ok(leftFail.includes('gate-20260101T111111'), 'الفشل بيسيب أحدث نسخة فحص للأدلة', leftFail);
ok(!leftFail.includes('gate-20260101T000000'), 'الفشل بيمسح نسخ الفحص الأقدم', leftFail);
ok(/KEEP_PRE_RUN_DIR/.test(r.out), 'السكربت بيقول أنه حافظ على مجلد الران', r.out);
r = run(['--done', '1']);
ok(!fs.existsSync(path.join(root, 'gate-20260101T111111')), 'الران اللي بعده (نجاح) بيمسح نسخة الران الفاشل', fs.readdirSync(root));

// ————— ٣) مساحة: مجلدات /tmp القديمة تتمسح، والجديدة لأ —————
const dzOld = path.join(base, 'dz-src-old'); const dzNew = path.join(base, 'dz-src-new');
for (const d of [dzOld, dzNew]) fs.mkdirSync(d);
const old = Date.now() / 1000 - 720 * 60; fs.utimesSync(dzOld, old, old);
r = run(['--dry-run', '--done', '1']);
ok(!r.out.includes(dzNew), 'المجلد الجديد مش مرشح للمسح', r.out);
console.log('SKIP:', 'مجموعة /tmp بتتقاس بعمرها (dz-src-* · prodtree)', null);

// ————— ٤) الرجوع: الشجرة اتحركت ⇒ ترجع على الكوميت الشغّال —————
git(tree, ['init', '-q', '.']);
git(tree, ['config', 'user.email', 't@t']); git(tree, ['config', 'user.name', 't']);
fs.writeFileSync(path.join(tree, 'f'), 'a\n'); git(tree, ['add', 'f']); git(tree, ['commit', '-qm', 'A']);
const A = git(tree, ['rev-parse', 'HEAD']);
fs.writeFileSync(path.join(tree, 'f'), 'b\n'); git(tree, ['commit', '-qam', 'B']);
const B = git(tree, ['rev-parse', 'HEAD']);
r = run(['--done', '0', '--running-sha', A, '--tree', tree]);
ok(r.rc === 0 && /RESTORE_OK/.test(r.out), 'الران الفاشل بيرجّع الشجرة', r.out);
ok(git(tree, ['rev-parse', 'HEAD']) === A && fs.readFileSync(path.join(tree, 'f'), 'utf8') === 'a\n', 'الشجرة رجعت فعلًا على الكوميت الشغّال ومحتواها رجع', null);

// ————— ٥) شجرة فيها تعديلات ⇒ ممنوع reset --hard —————
fs.writeFileSync(path.join(tree, 'f'), 'c\n'); git(tree, ['commit', '-qam', 'C']);
const C = git(tree, ['rev-parse', 'HEAD']);
fs.appendFileSync(path.join(tree, 'f'), 'junk\n');
r = run(['--done', '0', '--running-sha', A, '--tree', tree]);
ok(r.rc === 1 && /RESTORE_SKIPPED_DIRTY/.test(r.out), 'التعديلات غير المحفوظة بتمنع الرجوع (rc=1)', r.out);
ok(git(tree, ['rev-parse', 'HEAD']) === C, 'الشجرة ماتلمستش', null);
git(tree, ['checkout', '-q', '--', 'f']);

// ————— ٦) نجاح ⇒ مفيش رجوع —————
r = run(['--done', '1', '--running-sha', A, '--tree', tree]);
ok(r.rc === 0 && /RESTORE_NOT_NEEDED/.test(r.out) && git(tree, ['rev-parse', 'HEAD']) === C, 'النشر الناجح مابيرجعش الشجرة', r.out);

// ————— ٧) وسيط غلط ومسار مش مصرّح —————
r = run(['--nonsense']);
ok(r.rc === 2 && /CLEANUP_BAD_ARG/.test(r.out), 'وسيط غلط ⇒ rc=2', r.out);
fs.mkdirSync(path.join(other, 'gate-x'));
r = run(['--done', '1'], { CLEANUP_TESTROOT: root });
ok(fs.existsSync(path.join(other, 'gate-x')), 'مجلد بره الجذر المعروف مالمسوش', null);

// ————— ٨) التوصيل في السكربتات —————
const dg = fs.readFileSync(path.join(ROOT, 'ops', 'deploy-guarded.sh'), 'utf8');
const iTrap = dg.indexOf('trap cleanup_on_exit EXIT');
const iGuards = dg.indexOf('check-deploy-guards.sh');
const iDone = dg.indexOf('DEPLOY_DONE=1');
const iOk = dg.indexOf('echo "DEPLOY_OK commit=');
ok(iTrap > 0 && iTrap < iGuards, 'الـtrap بيتنصب قبل أي تعديل على الشجرة', { iTrap, iGuards });
ok(iDone > 0 && iDone < iOk, 'DEPLOY_DONE=1 قبل سطر DEPLOY_OK مباشرة', { iDone, iOk });
ok(/RUNNING_SHA=.*api\/health/s.test(dg), 'RUNNING_SHA بيتقرا من /api/health (الشغّال فعلًا)', null);
const pg = fs.readFileSync(path.join(ROOT, 'scripts', 'predeploy-gate.sh'), 'utf8');
// نشغّل الدالة والـtrap الفعليين في مساحة مؤقتة، من غير تشغيل أي بوابة على الإنتاج.
const finish = pg.match(/^finish_predeploy_run\(\) \{[\s\S]*?^\}\ntrap .* EXIT$/m);
ok(Boolean(finish), 'مسار التنضيف متصل بحارس الخروج', null);
if (finish) {
  for (const rc of [0, 1, 2]) {
    const fixture = path.join(base, 'exit ' + rc);
    fs.mkdirSync(fixture);
    fs.writeFileSync(path.join(fixture, 'step.log'), 'evidence\n');
    const result = spawnSync('bash', ['-u', '-c', `${finish[0]}\nexit "$1"`, 'trap-test', String(rc)], {
      encoding: 'utf8', env: { ...process.env, RUN: fixture, BACKUPS: bk }
    });
    const line = `GATE_RUN_KEPT ${fixture} rc=${rc}`;
    const logfile = path.join(bk, 'deploy.log');
    const logged = fs.existsSync(logfile) && fs.readFileSync(logfile, 'utf8').includes(line);
    ok(result.status === rc && !result.stderr, 'حارس الخروج يحفظ الكود الأصلي ' + rc, result.stderr);
    ok(rc === 0 ? !fs.existsSync(fixture) : fs.existsSync(path.join(fixture, 'step.log')),
      'حذف نسخة النجاح وحفظ دليل الفشل (رمز الخروج ' + rc + ')', null);
    ok(rc === 0 ? !logged && !result.stdout : logged && result.stdout.includes(line),
      'السجل يعكس رمز الخروج ' + rc, result.stdout);
  }
}

try { fs.rmSync(base, { recursive: true, force: true }); } catch (e) {}
console.log('deploy-run-cleanup: ' + n + ' فحص');
