// test/prune-tree-backups.test.cjs — يثبت حدود التقليم (أمر-٣١٢ · قرار محمد 2026-12-24):
// ١) نسخ الشجرة بس · ٢) ممنوع يلمس نسخ قاعدة البيانات · ٣) ممنوع يمسح نسخة هدف الرجوع · ٤) بيتنادى بعد النشر.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
let n = 0; const ok = (c, m, x) => { n++; if (!c) { console.error('✗ ' + m, x === undefined ? '' : JSON.stringify(x)); process.exitCode = 1; } else console.log('✓ ' + m); };
const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'ops', 'prune-tree-backups.sh');
const RB = '995e23545f591e7a17ab6d92be2be996ac510ca6';
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-prune-'));
const dir = path.join(base, 'bk'); fs.mkdirSync(dir);
const tree = path.join(base, 'tree'); fs.mkdirSync(path.join(tree, 'ops'), { recursive: true });
fs.writeFileSync(path.join(tree, 'ops', 'rollback-target.txt'), '# هدف\n' + RB + '\n');
const files = [
  'pre-deploy-tree-aaa001-20261221T000000Z.tar.gz',
  'pre-deploy-tree-aaa002-20261222T000000Z.tar.gz',
  'pre-deploy-tree-aaa003-20261223T000000Z.tar.gz',
  'pre-deploy-tree-aaa004-20261224T000000Z.tar.gz',
  'pre-deploy-tree-aaa005-20261225T000000Z.tar.gz',
  'pre-deploy-tree-' + RB.slice(0, 7) + '-20261220T000000Z.tar.gz',
  'app.db', 'app.db-wal', 'Diziel-backup-auto-2026-12-24-0345.dzbk', 'prod.bundle', 'old.zip', 'data.sqlite'
];
files.forEach((f, i) => { fs.writeFileSync(path.join(dir, f), 'x'); const t = 1700000000 + i; try { fs.utimesSync(path.join(dir, f), t, t); } catch (e) {} });
let out = '';
try { out = execFileSync('bash', [SCRIPT], { env: Object.assign({}, process.env, { TREEBK_DIR: dir, TREEBK_KEEP: '3', DEPLOY_TREE: tree }), encoding: 'utf8' }); }
catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
const left = fs.readdirSync(dir);
const dataSafe = ['app.db', 'app.db-wal', 'Diziel-backup-auto-2026-12-24-0345.dzbk', 'prod.bundle', 'old.zip', 'data.sqlite'].filter((f) => left.includes(f));
const rbFile = 'pre-deploy-tree-' + RB.slice(0, 7) + '-20261220T000000Z.tar.gz';
ok(dataSafe.length === 6, 'نسخ قاعدة البيانات والأرشيف مالمسهاش (٦/٦ باقيين)', { dataSafe });
ok(left.includes(rbFile), 'نسخة هدف الرجوع محمية رغم إنها الأقدم', { left });
const keptTrees = left.filter((f) => /^pre-deploy-tree-/.test(f) && f !== rbFile);
ok(keptTrees.length === 3, 'آخر ٣ نسخ شجرة بس (غير المحمية)', { keptTrees });
ok(/PRUNE_PROTECTED/.test(out), 'السكربت بيقول إنه حمى نسخة الرجوع', null);
ok(/PRUNE_OK/.test(out), 'التقليم خلص بنجاح', null);
const dg = fs.readFileSync(path.join(ROOT, 'ops', 'deploy-guarded.sh'), 'utf8');
const iPrune = dg.indexOf('prune-tree-backups.sh');
const iOk = dg.indexOf('DEPLOY_OK commit=');
ok(iPrune > 0 && iOk > 0 && iPrune < iOk, 'التقليم بيتنادى قبل سطر DEPLOY_OK (بعد النشر)', { iPrune, iOk });
ok(!/^ *git reset --hard "\$BASE"/m.test(dg), 'الرجوع مابيستخدمش BASE', null);
try { fs.rmSync(base, { recursive: true, force: true }); } catch (e) {}
console.log('prune-tree-backups: ' + n + ' فحص');
