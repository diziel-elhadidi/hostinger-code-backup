'use strict';
// test/monitor-tree-status.test.js — حقائق شجرة النشر في /api/monitor/status (طلب main ٢٢ ديسمبر ٢٠٢٦)
//   node test/monitor-tree-status.test.js
//
// وحدة بس: بيختبر monitor/tree.js على مستودعات مؤقتة في tmpdir.
// مفيش داتابيز، مفيش بوت للتطبيق، ومفيش أي لمس لشجرة برود أو للريبو الحقيقي.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const tree = require('../monitor/tree');

let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fails.push(name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra)));
}
function eq(name, got, want) { ok(name, JSON.stringify(got) === JSON.stringify(want), { got: got, want: want }); }

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dztree-'));
const GIT = ['-c', 'user.email=t@example.invalid', '-c', 'user.name=dz-test'];

function git(cwd, args) {
  return execFileSync('git', GIT.concat(args), { cwd: cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function mkRepo(name) {
  const d = path.join(TMP, name);
  fs.mkdirSync(d, { recursive: true });
  git(d, ['init', '-q']);
  fs.writeFileSync(path.join(d, 'a.txt'), 'a\n');
  git(d, ['add', '-A']);
  git(d, ['commit', '-q', '-m', 'init']);
  return d;
}

try {
  // ── ١) الشكل: الحقول الخمسة موجودة ولها أنواع صحيحة ─────────────────────
  {
    const f = tree.treeFacts({ noCache: true });
    const keys = ['tree_sha', 'tree_dirty', 'tree_on_remote', 'last_deploy_sha', 'last_deploy_at'];
    keys.forEach((k) => ok('field:' + k, Object.prototype.hasOwnProperty.call(f, k), Object.keys(f)));
    ok('tree_sha type', f.tree_sha === null || /^[0-9a-f]{40}$/.test(f.tree_sha), f.tree_sha);
    ok('tree_dirty type', f.tree_dirty === null || typeof f.tree_dirty === 'number', f.tree_dirty);
    ok('tree_on_remote type', f.tree_on_remote === null || typeof f.tree_on_remote === 'boolean', f.tree_on_remote);
    ok('last_deploy_sha type', f.last_deploy_sha === null || /^[0-9a-f]{6,40}$/.test(f.last_deploy_sha), f.last_deploy_sha);
  }

  // ── ٢) الشجرة النضيفة: صفر تعديلات، والـsha بيطلع ────────────────────────
  {
    const d = mkRepo('clean');
    const f = tree.treeFacts({ root: d, now: 1, deployLog: '/nonexistent/deploy.log' });
    ok('clean: tree_dirty=0', f.tree_dirty === 0, f.tree_dirty);
    ok('clean: tree_sha', /^[0-9a-f]{40}$/.test(String(f.tree_sha)), f.tree_sha);
    eq('clean: tree_on_remote=false', f.tree_on_remote, false);
    eq('clean: no deploy log', [f.last_deploy_sha, f.last_deploy_at], [null, null]);
  }

  // ── ٣) الشجرة المتسخة: التعديلات بتتحسب، والاستثناءات بالاسم بتتشال ────
  {
    const d = mkRepo('dirty');
    fs.writeFileSync(path.join(d, 'b.txt'), 'b\n');                    // غير متتبّع
    fs.writeFileSync(path.join(d, 'a.txt'), 'a2\n');                   // متعدّل
    eq('dirty: 2 changes', tree.treeFacts({ root: d, now: 1 }).tree_dirty, 2);

    // استثناءات وقت التشغيل: bootfp.json و ops-data/ و اللوجات ميتحسبوش
    fs.mkdirSync(path.join(d, 'public'), { recursive: true });
    fs.mkdirSync(path.join(d, 'ops-data'), { recursive: true });
    fs.writeFileSync(path.join(d, 'public', 'bootfp.json'), '{}\n');
    fs.writeFileSync(path.join(d, 'ops-data', 'app.db'), 'x');
    fs.writeFileSync(path.join(d, 'server.log'), 'x');
    eq('dirty: exclusions keep 2', tree.treeFacts({ root: d, now: 1 }).tree_dirty, 2);

    // ملف جديد حقيقي لازم يتحسب — الاستثناء مش عام
    fs.writeFileSync(path.join(d, 'public', 'real.js'), 'x\n');
    eq('dirty: real file counts', tree.treeFacts({ root: d, now: 1 }).tree_dirty, 3);

    // ولوج في public/ مستثنى
    fs.writeFileSync(path.join(d, 'public', 'err.log'), 'x');
    eq('dirty: public log excluded', tree.treeFacts({ root: d, now: 1 }).tree_dirty, 3);
  }

  // ── ٤) git مش متاح / مش ريبو: null ومفيش كسر ────────────────────────────
  {
    const d = path.join(TMP, 'notrepo');
    fs.mkdirSync(d, { recursive: true });
    let threw = null;
    let f = null;
    try { f = tree.treeFacts({ root: d, now: 1 }); } catch (e) { threw = e; }
    ok('norepo: no throw', threw === null, threw && threw.message);
    ok('norepo: object returned', f && typeof f === 'object');
    if (f) {
      eq('norepo: tree_sha null', f.tree_sha, null);
      eq('norepo: tree_dirty null', f.tree_dirty, null);
      eq('norepo: tree_on_remote null', f.tree_on_remote, null);
    }

    // مسار مش موجود أصلًا
    let threw2 = null;
    try { tree.treeFacts({ root: path.join(TMP, 'nope-' + Date.now()), now: 1 }); } catch (e) { threw2 = e; }
    ok('missing root: no throw', threw2 === null, threw2 && threw2.message);
  }

  // ── ٥) الكاش: نداءين في الدقيقة بيرجّعوا نفس اللقطة ─────────────────────
  {
    tree._resetCache();
    const a = tree.treeFacts({ now: 1000 });
    const b = tree.treeFacts({ now: 1000 + 30 * 1000 });
    ok('cache: same object within a minute', a === b);
    const c = tree.treeFacts({ now: 1000 + 2 * 60 * 1000 });
    ok('cache: recomputes after a minute', c !== a);
  }

  // ── ٦) آخر نشر: قراية DEPLOY_RECORD ─────────────────────────────────────
  {
    const log = path.join(TMP, 'deploy.log');
    // نفس صيغة deploy.log الحقيقية: DEPLOY_RECORD | <ISO> | commit=<sha> | ...
    fs.writeFileSync(log, [
      'DEPLOY_RECORD | 2026-12-20T01:00:00Z | commit=aaaaaaaaaa | base=1 | what=old | verify=ok | rollback=x',
      'DEPLOY_RECORD | 2026-12-22T11:20:12Z | commit=6b4d42c057681b32a9c347d40d79e493b8348cb1 | base=2 | what=new | verify=ok | rollback=x',
      'tail noise',
    ].join('\n'));
    const f = tree.treeFacts({ root: path.join(TMP, 'clean'), now: 1, deployLog: log });
    eq('deploy: last sha', f.last_deploy_sha, '6b4d42c057681b32a9c347d40d79e493b8348cb1');
    eq('deploy: last at', f.last_deploy_at, '2026-12-22T11:20:12Z');
  }

  // ── ٧) الراوت بيعرض الحقول: snapshot بيرجّعها ────────────────────────────
  {
    const src = fs.readFileSync(path.join(__dirname, '..', 'monitor', 'status.js'), 'utf8');
    ok('status.js calls treeFacts', /treeFacts\s*\(/.test(src));
    ok('status.js passes now', /treeFacts\s*\(\s*\{\s*now/.test(src));
  }
  // ── ٨) توكن القراءة: القرار الحقيقي على req حقيقي ────────────────────────
  {
    const dir = path.join(TMP, 'data');
    fs.mkdirSync(dir, { recursive: true });
    const TK = require('../monitor/token');
    const fakeD = { DATA_DIR: dir };
    const tf = TK.tokenFile(fakeD);
    const req = (hdr, url) => ({ headers: hdr || {}, url: url || '/api/monitor/status' });
    eq('allow: مفيش توكن ولا ملف → false', TK.allow(req(), fakeD), false);
    const tok = 'a'.repeat(48);
    fs.writeFileSync(tf, tok);
    eq('allow: الهيدر الصح → true', TK.allow(req({ 'x-monitor-token': tok }), fakeD), true);
    eq('allow: ?token= الصح → true', TK.allow(req({}, '/api/monitor/status?token=' + tok), fakeD), true);
    eq('allow: توكن غلط → false', TK.allow(req({ 'x-monitor-token': 'b'.repeat(48) }), fakeD), false);
    eq('allow: توكن قصير → false', TK.allow(req({ 'x-monitor-token': 'abc' }), fakeD), false);
    eq('allow: هيدر فاضي → false', TK.allow(req({ 'x-monitor-token': '' }), fakeD), false);
    eq('allow: req بايظ → false', TK.allow(null, fakeD), false);
    eq('allow: D من غير DATA_DIR → false', TK.allow(req({ 'x-monitor-token': tok }), {}), false);
    fs.writeFileSync(tf, 'c'.repeat(48));
    eq('allow: بعد تغيير الملف التوكن القديم باطل', TK.allow(req({ 'x-monitor-token': tok }), fakeD), false);
    eq('allow: بعد تغيير الملف التوكن الجديد شغال', TK.allow(req({ 'x-monitor-token': 'c'.repeat(48) }), fakeD), true);
    fs.unlinkSync(tf);
    eq('allow: readToken مش بتنشئ ملف', TK.readToken(fakeD), '');
    ok('allow: الملف لسه مش موجود', !fs.existsSync(tf));
    const mon = require('../monitor');
    ok('monitor.tokenOk = token.tokenOk (منطق واحد)', mon.tokenOk === TK.tokenOk);
  }

} catch (e) {
  fails.push('EXCEPTION: ' + (e && e.stack ? e.stack.split('\n')[0] : e));
} finally {
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { }
}

if (fails.length) {
  console.log('FAIL ' + fails.length + ' / pass ' + pass);
  fails.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
console.log('OK monitor-tree-status: ' + pass + ' checks');
