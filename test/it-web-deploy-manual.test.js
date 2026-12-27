'use strict';
// WEB-DEPLOY-MANUAL — مؤشر النشر كان بيتكتب في ملف واحد (.deployed_sha) بس،
// وحارس البصمات بيقرا .deployed-commit ⇒ الحارس أعمى، والافتراضي كان فرع قديم (colloquial-v3).
// السلوك المقاس: ops/deployed-sha.sh على شجرة ومستودع مصطنعين — بيكتب العلامتين،
// والافتراضي فرع النشر الرسمي release.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

const script = path.join(__dirname, '..', 'ops', 'deployed-sha.sh');
ok(fs.existsSync(script), 'WEB-DEPLOY-MANUAL · سكربت المؤشر ops/deployed-sha.sh موجود');
if (fs.existsSync(script)) {
  const d = fs.mkdtempSync('/tmp/it-webdeploy-');
  const SRC = path.join(d, 'src'), TREE = path.join(d, 'tree');
  const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 'it', GIT_AUTHOR_EMAIL: 'it@test', GIT_COMMITTER_NAME: 'it', GIT_COMMITTER_EMAIL: 'it@test' });
  const g = (...a) => execFileSync('git', a, { cwd: SRC, encoding: 'utf8', env });
  try {
    fs.mkdirSync(SRC); fs.mkdirSync(TREE);
    g('init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(SRC, 'app.js'), 'console.log(1);\n');
    fs.writeFileSync(path.join(SRC, 'index.html'), '<html></html>\n');
    g('add', '-A'); g('commit', '-qm', 'release content');
    const sha = g('rev-parse', 'HEAD').trim();
    g('branch', 'release');
    g('update-ref', 'refs/remotes/origin/release', sha);   // الفرع الرسمي فقط — مفيش origin/colloquial-v3
    fs.writeFileSync(path.join(TREE, 'app.js'), 'console.log(1);\n');
    fs.writeFileSync(path.join(TREE, 'index.html'), '<html></html>\n');
    let out = '', rc = 0;
    try { out = execFileSync('bash', [script], { cwd: TREE, encoding: 'utf8', env: Object.assign({}, env, { DZ_TREE: TREE, DZ_SRC_REPO: SRC }) }); }
    catch (e) { rc = e.status || 1; out = String((e.stdout || '') + (e.stderr || '')); }
    ok(rc === 0 && /DEPLOYED_SHA_WRITTEN/.test(out), 'WEB-DEPLOY-MANUAL · السكربت بيمشي على الافتراضي (origin/release)', 'rc=' + rc + ' ' + out.trim().slice(0, 200));
    const shaFile = path.join(TREE, '.deployed_sha'), comFile = path.join(TREE, '.deployed-commit');
    ok(fs.existsSync(shaFile) && fs.readFileSync(shaFile, 'utf8').trim() === sha, 'WEB-DEPLOY-MANUAL · .deployed_sha مكتوب بالـsha الصح', fs.existsSync(shaFile) ? fs.readFileSync(shaFile, 'utf8').trim() : 'missing');
    ok(fs.existsSync(comFile) && fs.readFileSync(comFile, 'utf8').trim() === sha, 'WEB-DEPLOY-MANUAL · .deployed-commit مكتوب (حارس البصمات بيقراه)', fs.existsSync(comFile) ? fs.readFileSync(comFile, 'utf8').trim() : 'missing');
  } catch (e) { ok(false, 'WEB-DEPLOY-MANUAL · تجهيز الشجرة والمستودع المصطنعين', String((e && e.message) || e).slice(0, 300)); }
  try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { }
}
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
