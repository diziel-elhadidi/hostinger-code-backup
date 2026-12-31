'use strict';
// PROD-NOT-DEPLOYED-FROM-RELEASE · PROD-BRANCH-UNDOCUMENTED · INTEG-HEAD-MOVES-DIRECT
// الحُرّاس التلاتة: سكربت بيقارن شجرة برود بـ`release`، سكربت بيكشف كوميتات مباشرة على `integ/*`،
// وتوثيق فرع برود. **فحص وتبليغ بس** — خروج ٠ من غير --strict، و١ مع --strict.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const PROD = path.join(ROOT, 'ops', 'prod-branch-check.sh');
const INTEG = path.join(ROOT, 'ops', 'integ-direct-commit-check.sh');
const DOC = path.join(ROOT, 'docs', 'PROD-BRANCH.md');
ok(fs.existsSync(PROD) && fs.existsSync(INTEG) && fs.existsSync(DOC), 'PROD-BRANCH-UNDOCUMENTED: السكربتين والتوثيق موجودين');

// مستودع مؤقت: release + شجرة "برود" على كوميت تاني
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-prodguard-'));
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8', env: Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }) });
git(tmp, 'init', '-q', '-b', 'release');
fs.writeFileSync(path.join(tmp, 'a.txt'), '1'); git(tmp, 'add', '.'); git(tmp, 'commit', '-qm', 'one');
git(tmp, 'checkout', '-q', '-b', 'prod-tree'); fs.writeFileSync(path.join(tmp, 'b.txt'), '2'); git(tmp, 'add', '.'); git(tmp, 'commit', '-qm', 'two');
git(tmp, 'checkout', '-q', 'release');
const run = (env) => spawnSync('bash', [PROD], { encoding: 'utf8', env: Object.assign({}, process.env, { PROD_TREE: tmp, PROD_BRANCH: 'release' }, env || {}) });

// ١) شجرة = release ⇒ OK وخروج ٠
{
  const r = run({});
  ok(r.status === 0 && /PROD_BRANCH_OK/.test(r.stdout), 'PROD-NOT-DEPLOYED-FROM-RELEASE: شجرة مطابقة لـrelease ⇒ PROD_BRANCH_OK وخروج ٠', (r.stdout || '').trim());
}

// ٢) شجرة على كوميت تاني ⇒ انحراف + خروج ٠ (تبليغ مش منع)
{
  git(tmp, 'checkout', '-q', 'prod-tree');
  const r = run({});
  ok(r.status === 0 && /PROD_BRANCH_DRIFT/.test(r.stdout), 'PROD-NOT-DEPLOYED-FROM-RELEASE: شجرة مختلفة ⇒ PROD_BRANCH_DRIFT وبرضه خروج ٠ (تبليغ مش منع)', (r.stdout || '').trim());
  ok(/commits_on_prod_not_release=1/.test(r.stdout), 'PROD-NOT-DEPLOYED-FROM-RELEASE: بيقول كام كوميت على برود مش في release', (r.stdout || '').trim());

  // ٣) --strict ⇒ منع لما يتقرر
  const s = spawnSync('bash', [PROD, '--strict'], { encoding: 'utf8', env: Object.assign({}, process.env, { PROD_TREE: tmp, PROD_BRANCH: 'release' }) });
  ok(s.status === 1, 'PROD-NOT-DEPLOYED-FROM-RELEASE: --strict بيرجع ١ عند الانحراف (المنع بمفتاح، مش افتراضي)', s.status);
}

// ٤) فرع برود مش موجود ⇒ PROD_BRANCH_UNKNOWN مش كراش
{
  const r = spawnSync('bash', [PROD], { encoding: 'utf8', env: Object.assign({}, process.env, { PROD_TREE: tmp, PROD_BRANCH: 'nope' }) });
  ok(r.status === 0 && /PROD_BRANCH_UNKNOWN/.test(r.stdout), 'PROD-NOT-DEPLOYED-FROM-RELEASE: فرع مش موجود ⇒ UNKNOWN مش كراش', (r.stdout || '').trim());
}

// ٥) integ: كوميت مباشر (مش من فرع شغل) بيتكشف، ومن غير --strict خروج ٠
{
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-integguard-'));
  git(repo, 'init', '-q', '-b', 'integ/20261225');
  fs.writeFileSync(path.join(repo, 'x.txt'), '1'); git(repo, 'add', '.'); git(repo, 'commit', '-qm', 'direct on integ');
  const r = spawnSync('bash', [INTEG], { encoding: 'utf8', cwd: repo, env: Object.assign({}, process.env, { REPO: repo }) });
  ok(r.status === 0 && /INTEG_DIRECT_COMMITS/.test(r.stdout), 'INTEG-HEAD-MOVES-DIRECT: كوميت مباشر على integ بيتكشف وخروج ٠ (تبليغ)', (r.stdout || '').trim());
  ok(/count=1/.test(r.stdout), 'INTEG-HEAD-MOVES-DIRECT: العدد صح (١)', (r.stdout || '').trim());
  const s = spawnSync('bash', [INTEG, '--strict'], { encoding: 'utf8', cwd: repo, env: Object.assign({}, process.env, { REPO: repo }) });
  ok(s.status === 1, 'INTEG-HEAD-MOVES-DIRECT: --strict بيرجع ١ (المنع بمفتاح)', s.status);
  fs.rmSync(repo, { recursive: true, force: true });
}

// ٦) التوثيق بيقول الفرع الصح (release) وبيفرّق عن prod
{
  const doc = fs.readFileSync(DOC, 'utf8');
  ok(/`release`/.test(doc) && /مش مصدر النشر/.test(doc), 'PROD-BRANCH-UNDOCUMENTED: التوثيق بيحدد release كمصدر وبيوضح إن prod مش مصدر');
  ok(/prod-branch-check\.sh/.test(doc) && /integ-direct-commit-check\.sh/.test(doc), 'PROD-BRANCH-UNDOCUMENTED: التوثيق بيشاور على الحُرّاس الاتنين');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nprod-branch-guards: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
