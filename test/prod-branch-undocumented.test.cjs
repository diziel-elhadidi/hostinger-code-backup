'use strict';
// PROD-BRANCH-UNDOCUMENTED: التيست بيثبت العيب — فرع النشر اللي برود شغال منه مش مذكور في أي مستند
const N = require('./_named')('PROD-BRANCH-UNDOCUMENTED');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
(async () => {
  let out = '';
  try { out = execFileSync('git', ['symbolic-ref', 'refs/remotes/origin/HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (e) { out = ''; }
  const branch = out.replace('refs/remotes/origin/', '');
  N.ok(!!branch, 'فرع النشر مقروء من origin/HEAD', branch);
  // مستندات النشر بس — ملفات تقارير الدفعات (BATCH-*.md) مستثناة عشان التيست ما يقيسش نفسه
  const DOCS = ['DEPLOY.md', 'DEPLOYED.md', 'DEPLOY-NOTES.md', 'README.md', 'CLAUDE.md', 'RULES.md', 'CONTRIBUTING.md', 'NOTES.md'];
  const docs = DOCS.filter((f) => { try { return fs.statSync(path.join(ROOT, f)).isFile(); } catch (e) { return false; } });
  const hits = docs.filter((f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8').includes(branch); } catch (e) { return false; } });
  console.log('BRANCH ' + branch);
  console.log('DOCS_MENTIONING ' + JSON.stringify(hits));
  N.ok(hits.length === 0, 'فرع النشر مش مذكور في أي مستند (العيب مقيس)', { branch, hits });
  N.done();
})();
