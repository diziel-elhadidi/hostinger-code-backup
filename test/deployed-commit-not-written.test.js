'use strict';
// ============================================================================
// test/deployed-commit-not-written.test.js — DEPLOYED-COMMIT-NOT-WRITTEN
//   العيب: حارس البصمات بيقرا `hbuilds/.deployed-commit`، وسكربت النشر المحروس
//   (`ops/deploy-guarded.sh`) كان بيكتب `.deployed_sha` بس — فالحارس بيقرا ملف مش موجود ويعدّي في صمت.
//   الحل: السكربت بيكتب الملفين ويتأكد من الاتنين، وأي فشل كتابة = fail_closed.
//   node test/deployed-commit-not-written.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const SCRIPT = path.join(ROOT, 'ops', 'deploy-guarded.sh');
const src = fs.readFileSync(SCRIPT, 'utf8');

// ١) حارس ثابت: السكربت بيكتب الملفين ويتأكد من الاتنين
ok('١) بيكتب .deployed-commit', /printf '%s\\n' "\$FULL" > "\$HB\/\.deployed-commit\.tmp"/.test(src), 'مفيش سطر كتابة .deployed-commit');
ok('١) بيتأكد من .deployed-commit بعد الكتابة', /\[ "\$\(cat "\$HB\/\.deployed-commit" 2>\/dev\/null\)" = "\$FULL" \] \|\| fail_closed "deployed_commit_write"/.test(src), 'مفيش تحقق');
ok('١) بيكتب .deployed_sha كمان (مفيش انحدار)', /\.deployed_sha\.tmp/.test(src));

// ٢) نفس الميكانيكا اللي في السكربت بتشتغل فعليًا (printf → chmod → mv → تحقق)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-deployed-commit-'));
try {
  const FULL = 'abc123def456';
  const sh = [
    'set -e',
    'HB="$1"; FULL="$2"',
    'printf \'%s\\n\' "$FULL" > "$HB/.deployed_sha.tmp" && chmod 644 "$HB/.deployed_sha.tmp" && mv -f "$HB/.deployed_sha.tmp" "$HB/.deployed_sha"',
    'printf \'%s\\n\' "$FULL" > "$HB/.deployed-commit.tmp" && chmod 644 "$HB/.deployed-commit.tmp" && mv -f "$HB/.deployed-commit.tmp" "$HB/.deployed-commit"',
    '[ "$(cat "$HB/.deployed_sha" 2>/dev/null)" = "$FULL" ] || exit 3',
    '[ "$(cat "$HB/.deployed-commit" 2>/dev/null)" = "$FULL" ] || exit 4',
  ].join('\n');
  let rc = 0;
  try { execFileSync('bash', ['-c', sh, 'bash', tmp, FULL], { encoding: 'utf8' }); } catch (e) { rc = e.status || 1; }
  ok('٢) الكتابة والتحقق نجحوا', rc === 0, 'rc=' + rc);
  ok('٢) الملفان موجودين', fs.existsSync(path.join(tmp, '.deployed_sha')) && fs.existsSync(path.join(tmp, '.deployed-commit')));
  ok('٢) الملفان بنفس الكوميت', fs.readFileSync(path.join(tmp, '.deployed-commit'), 'utf8').trim() === FULL && fs.readFileSync(path.join(tmp, '.deployed_sha'), 'utf8').trim() === FULL);
  ok('٢) صلاحية ٦٤٤', (fs.statSync(path.join(tmp, '.deployed-commit')).mode & 0o777) === 0o644, (fs.statSync(path.join(tmp, '.deployed-commit')).mode & 0o777).toString(8));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// ٣) صيغة السكربت سليمة
let syn = 0;
try { execFileSync('bash', ['-n', SCRIPT], { encoding: 'utf8' }); } catch (e) { syn = 1; }
ok('٣) bash -n على السكربت', syn === 0);

console.log('deployed-commit-not-written: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
