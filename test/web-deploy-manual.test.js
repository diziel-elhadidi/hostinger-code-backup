'use strict';
// test/web-deploy-manual.test.js — WEB-DEPLOY-MANUAL (٢٢ ديسمبر ٢٠٢٦)
// البند: النشر اليدوي كان بيفتح على فرع قديم (DZ_BRANCH:-colloquial-v3) وكان بيكتب
// .deployed_sha بس من غير .deployed-commit — فحارس البصمات كان بيقرا ملف مش موجود.
//
// التيست بيشغّل الكود الحقيقي من ops-tools/deploy.sh (مش بيقري نصه ويقارن regex):
//   • سطر الفرع الافتراضي بيتنفذ في bash ويتقاس ناتجه
//   • دالة mark_deployed() بتتقص من الملف وتتنفذ على مجلد مؤقت ويتأكد إنها بتكتب الملفين
//   • وكل مكان في السكربت بيكتب مؤشر النشر لازم يعدّي على الدالة دي
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SH = path.join(ROOT, 'ops-tools', 'deploy.sh');
const src = fs.readFileSync(SH, 'utf8');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) pass++; else fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); };

function bash(script) {
  return cp.spawnSync('bash', ['-c', script], { encoding: 'utf8', timeout: 20000 });
}

// ---------- ١) الفرع الافتراضي: بننفّذ السطر الحقيقي ----------
(function defaultBranch() {
  const line = (src.match(/^BR="\$\{DZ_BRANCH:-([^}"]*)\}"/m) || [])[0];
  ok('السكربت فيه سطر BR= بالشكل المتوقع', !!line, line);
  if (!line) return;
  const noEnv = bash('unset DZ_BRANCH; ' + line + '; printf %s "$BR"');
  ok('الافتراضي release مش فرع قديم', noEnv.stdout === 'release', { got: noEnv.stdout, stderr: noEnv.stderr.slice(0, 120) });
  const withEnv = bash('DZ_BRANCH=hotfix/x; ' + line + '; printf %s "$BR"');
  ok('DZ_BRANCH لسه بيتحكم لو اتقال صريح', withEnv.stdout === 'hotfix/x', withEnv.stdout);
  ok('مفيش أي افتراضي على colloquial-v3', !/DZ_BRANCH:-colloquial-v3/.test(src), null);
})();

// ---------- ٢) mark_deployed() بتتنفذ فعلًا وبتكتب الملفين ----------
(function markWritesBoth() {
  // نقص الدالة من الملف الحقيقي (من السطر للي فيه الاسم لحد القوس اللي يقفلها)
  const m = src.match(/(^mark_deployed\(\) \{[\s\S]*?\n\})/m);
  ok('السكربت فيه دالة mark_deployed()', !!m, m ? m[1].split('\n').length + ' سطر' : 'مفيش');
  if (!m) return;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dzmark-'));
  const hb = path.join(tmp, 'hbuilds');
  fs.mkdirSync(hb, { recursive: true });
  const script = m[1] + '\nmark_deployed "' + 'abc1234' + '" "' + hb + '"\n';
  const r = bash(script);
  ok('mark_deployed رجعت بنجاح', r.status === 0, { status: r.status, stderr: String(r.stderr || '').slice(0, 160) });
  const shaFile = path.join(hb, '.deployed_sha');
  const commitFile = path.join(hb, '.deployed-commit');
  ok('.deployed_sha اتكتب', fs.existsSync(shaFile) && fs.readFileSync(shaFile, 'utf8').trim() === 'abc1234', fs.existsSync(shaFile) ? fs.readFileSync(shaFile, 'utf8').trim() : 'مفيش ملف');
  ok('.deployed-commit اتكتب في نفس اللحظة', fs.existsSync(commitFile) && fs.readFileSync(commitFile, 'utf8').trim() === 'abc1234', fs.existsSync(commitFile) ? fs.readFileSync(commitFile, 'utf8').trim() : 'مفيش ملف');
  fs.rmSync(tmp, { recursive: true, force: true });
})();

// ---------- ٣) كل كتابة لمؤشر النشر بتعدّي على الدالة ----------
(function noRawWrites() {
  const rawWrites = (src.match(/echo\s+"\$TARGET"\s*>\s*"\$HB\/\.deployed_sha"/g) || []).length;
  ok('مفيش كتابة مباشرة لـ.deployed_sha بره الدالة', rawWrites === 0, rawWrites);
  const calls = (src.match(/mark_deployed\s+"\$TARGET"\s+"\$HB"/g) || []).length;
  ok('الدالة مستخدمة في المسارين (مطابق = منشور · نشر جديد)', calls === 2, calls);
  ok('التحقق بيفحص .deployed-commit كمان', /VERIFY_FAIL deployed_commit/.test(src), null);
})();

// ---------- ٤) ops/deployed-sha.sh: نفس العقد (افتراضي release + الملفين) ----------
(function deployedShaScript() {
  const sh = fs.readFileSync(path.join(ROOT, 'ops', 'deployed-sha.sh'), 'utf8');
  const line = (sh.match(/^REF="\$\{[^}]*:-([^}"]*)\}"/m) || [])[0];
  ok('deployed-sha.sh فيه سطر REF=', !!line, line);
  if (line) {
    const r = bash(line + '; printf %s "$REF"');
    ok('deployed-sha: الافتراضي origin/release', r.stdout === 'origin/release', r.stdout);
  }
  ok('deployed-sha: مفيش افتراضي colloquial-v3', !/:-origin\/colloquial-v3/.test(sh), null);
  const m = sh.match(/(^mark_both\(\) \{[\s\S]*?\n\})/m);
  ok('deployed-sha: فيه mark_both() بتكتب الملفين', !!m, m ? 'موجودة' : 'مفيش');
  if (m) {
    const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'dzmark2-'));
    const r = bash(m[1] + '\nmark_both "deadbeef" "' + tmp2 + '"\n');
    const a = (() => { try { return fs.readFileSync(path.join(tmp2, '.deployed_sha'), 'utf8').trim(); } catch (e) { return null; } })();
    const c = (() => { try { return fs.readFileSync(path.join(tmp2, '.deployed-commit'), 'utf8').trim(); } catch (e) { return null; } })();
    ok('deployed-sha: mark_both كتب .deployed_sha و.deployed-commit', r.status === 0 && a === 'deadbeef' && c === 'deadbeef', { status: r.status, sha: a, commit: c });
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
console.log('✓ ' + pass + ' فحص ناجح — WEB-DEPLOY-MANUAL');
process.exit(0);
