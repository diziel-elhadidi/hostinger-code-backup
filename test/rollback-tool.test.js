'use strict';
// ============================================================================
// test/rollback-tool.test.js — أداة الرجوع (أمر-٢٧٠ بند ٣)
//   السكربت لازم يرفض لو .deployed_sha مش مطابق، ويختار الكوميت من سجل النشر الموثوق.
//   node test/rollback-tool.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const SH = path.join(ROOT, 'tools', 'rollback.sh');

// ---------- ١) الأداة موجودة وقابلة للتنفيذ ----------
ok(fs.existsSync(SH), '١) tools/rollback.sh موجود');
ok(fs.existsSync(SH) && (fs.statSync(SH).mode & 0o111) !== 0, '١) الأداة قابلة للتنفيذ');
if (!fs.existsSync(SH)) {
  console.log(fails ? '\nFAILED rollback-tool — ' + fails + '/' + checks : '');
  process.exit(1);
}

// ---------- ٢) تجهيز شجرة وهمية ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-test-'));
const live = path.join(tmp, 'live'); fs.mkdirSync(live);
const hb = path.join(tmp, 'hbuilds'); fs.mkdirSync(hb);
const dlog = path.join(tmp, 'deploy.log');
const git = (a) => execFileSync('git', a, { cwd: live, encoding: 'utf8' }).trim();
git(['init', '-q']); git(['config', 'user.email', 't@t']); git(['config', 'user.name', 't']);
const commits = [];
for (const n of ['one', 'two', 'three']) {
  fs.writeFileSync(path.join(live, 'f.txt'), n);
  git(['add', '.']); git(['commit', '-q', '-m', n]);
  commits.push(git(['rev-parse', 'HEAD']));
}
fs.writeFileSync(dlog, [
  `DEPLOY_RECORD | 2026-12-23T09:31:19Z | commit=${commits[0].slice(0, 10)} | base=x | what=نشر بالغلاف المحروس | verify=ok`,
  `DEPLOY_RECORD | 2026-12-23T11:30:29Z | commit=${commits[2].slice(0, 10)} REFUSED_GATE_FAIL | base=${commits[0].slice(0, 10)}`,
  `DEPLOY_RECORD | 2026-12-23T11:50:37Z | commit=${commits[2].slice(0, 10)} REFUSED_GATE_FAIL | base=${commits[0].slice(0, 10)}`
].join('\n') + '\n');

function run(env) {
  const r = spawnSync('bash', [SH], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { DZ_LIVE: live, DZ_HB: hb, DZ_DEPLOY_LOG: dlog, DZ_HEALTH: 'http://127.0.0.1:1/none', DZ_DRY: '1' }, env || {})
  });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ---------- ٣) .deployed_sha مش مطابق ⇒ يرفض ----------
fs.writeFileSync(path.join(hb, '.deployed_sha'), commits[0] + '\n');
let r = run();
ok(r.code === 2, '٣) sha مش مطابق ⇒ خروج ٢', 'code=' + r.code + ' ' + r.out.trim().slice(0, 90));
ok(/ROLLBACK_REFUSED sha_mismatch/.test(r.out), '٣) والسبب مكتوب: sha_mismatch', r.out.trim().slice(0, 90));
ok(git(['rev-parse', 'HEAD']) === commits[2], '٣) والشجرة مااتحركتش', git(['rev-parse', '--short', 'HEAD']));

// ---------- ٤) مطابق ⇒ يختار آخر نشر ناجح، ويتخطى المرفوض ----------
fs.writeFileSync(path.join(hb, '.deployed_sha'), commits[2] + '\n');
r = run();
ok(r.code === 0, '٤) مطابق ⇒ بيعدّي', 'code=' + r.code + ' ' + r.out.trim().slice(0, 90));
ok(r.out.indexOf('ROLLBACK_DRY') >= 0, '٤) بيطبع خطة الرجوع', r.out.trim().slice(0, 90));
ok(r.out.indexOf(commits[0].slice(0, 10)) > 0, '٤) الهدف = آخر نشر ناجح مش آخر سطر مرفوض', r.out.trim().slice(0, 110));
ok(r.out.indexOf(commits[2].slice(0, 10) + ' REFUSED') < 0, '٤) ماختارش السطر المرفوض');

// ---------- ٥) سجل مافيهوش نشر ناجح ⇒ يرفض ----------
fs.writeFileSync(dlog, `DEPLOY_RECORD | 2026-12-23T11:50:37Z | commit=${commits[2].slice(0, 10)} REFUSED_GATE_FAIL | base=x\n`);
r = run();
ok(r.code === 2 && /no_successful_deploy_in_log/.test(r.out), '٥) مفيش نشر ناجح ⇒ رفض', r.out.trim().slice(0, 90));

// ---------- ٦) --to ليكوميت مش في الريبو ⇒ يرفض ----------
fs.writeFileSync(dlog, `DEPLOY_RECORD | 2026-12-23T09:31:19Z | commit=${commits[0].slice(0, 10)} | what=نشر بالغلاف المحروس\n`);
const r6 = spawnSync('bash', [SH, '--to', 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef'], {
  encoding: 'utf8',
  env: Object.assign({}, process.env, { DZ_LIVE: live, DZ_HB: hb, DZ_DEPLOY_LOG: dlog, DZ_HEALTH: 'http://127.0.0.1:1/none', DZ_DRY: '1' })
});
const out6 = (r6.stdout || '') + (r6.stderr || '');
ok(r6.status === 2 && /target_not_in_repo/.test(out6), '٦) كوميت مش موجود ⇒ رفض', out6.trim().slice(0, 90));

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? '\nFAILED rollback-tool — ' + fails + '/' + checks : '\nOK rollback-tool — ' + checks + '/' + checks + ' فحص: أداة الرجوع بترفض الغلط وبتختار الصح');
process.exit(fails ? 1 : 0);
