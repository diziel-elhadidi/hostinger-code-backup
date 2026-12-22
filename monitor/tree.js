'use strict';
// monitor/tree.js — حقائق شجرة النشر للقراءة من برّه (طلب main ٢٢ ديسمبر ٢٠٢٦).
//
// ليه: البوابة بتمنع النشر *منها*، مش بتمنع حد يعدّل الشجرة الحية ويعمل restart.
// ٢٢ ديسمبر: كوميت 6b4d42c0 اتعمل جوّه شجرة برود من غير أمر ولا DEPLOY_OK، واتلقط بعد ٣ ساعات.
// الحارس الخارجي محتاج يشوف: الـsha الحالي · فيه تعديلات غير متكومّتة؟ · الـsha موجود على الريموت؟ ·
// وآخر نشر مسجّل.
//
// قراية بس. مفيش أي git write هنا. ولو git مش متاح أو المجلد مش ريبو، القيم تبقى null والنداء ميتكسّرش.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const TREE_ROOT = path.resolve(__dirname, '..');
const DEPLOY_LOG = process.env.DEPLOY_LOG || '/home/u203575446/private-backups-diziel/deploy.log';
const CACHE_MS = 60 * 1000;   // الحساب مش في كل طلب

// استثناءات صريحة بالاسم — ملفات التطبيق بيكتبها بنفسه وقت التشغيل.
// استثناء عام معناه حارس أعمى، فمفيش استثناء عام هنا.
const DIRTY_EXCLUDE = [
  /^\s*\S{1,2}\s+public\/bootfp\.json$/,
  /^\s*\S{1,2}\s+\.dz-security\/bootfp\.json$/,
  /^\s*\S{1,2}\s+public\/[^/]*\.log$/,
  /^\s*\S{1,2}\s+ops-data\//,
  /^\s*\S{1,2}\s+tmp\//,
  /^\s*\S{1,2}\s+[^/]*\.log$/,
];

let _cache = { at: 0, val: null };

function _git(args, root) {
  return execFileSync('git', args, {
    cwd: root, encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function dirtyCount(porcelain, exclude) {
  const ex = exclude || DIRTY_EXCLUDE;
  return String(porcelain || '')
    .split('\n')
    .filter((l) => l && !ex.some((re) => re.test(l)))
    .length;
}

function lastDeploy(logPath) {
  try {
    const txt = fs.readFileSync(logPath || DEPLOY_LOG, 'utf8');
    const lines = txt.split('\n').filter((l) => l.includes('DEPLOY_RECORD'));
    const last = lines.length ? lines[lines.length - 1] : '';
    const sha = (last.match(/commit=([0-9a-f]{6,40})/) || [])[1] || null;
    const at = (last.match(/\|\s*(\d{4}-\d{2}-\d{2}T[0-9:.]+Z)\s*\|/) || [])[1] || null;
    return { sha: sha, at: at };
  } catch (e) {
    return { sha: null, at: null };
  }
}

// opts: { now, root, deployLog, noCache } — كلها اختيارية، والافتراضي هو الشجرة الحقيقية.
function treeFacts(opts) {
  const o = opts || {};
  const now = Number(o.now || Date.now());
  const root = o.root || TREE_ROOT;
  if (!o.noCache && _cache.val && now - _cache.at < CACHE_MS && root === TREE_ROOT) return _cache.val;

  const out = {
    tree_sha: null,
    tree_dirty: null,
    tree_on_remote: null,
    last_deploy_sha: null,
    last_deploy_at: null,
  };

  try { out.tree_sha = _git(['rev-parse', 'HEAD'], root) || null; } catch (e) { out.tree_sha = null; }
  // -uall: من غيرها جيت بيلخّص المجلدات غير المتتبّعة في سطر واحد (?? public/)
  // والاستثناء بالاسم بيبقى أعمى. سطر لكل ملف = الاستثناءات بتشتغل بجد.
  try { out.tree_dirty = dirtyCount(_git(['status', '--porcelain', '-uall'], root), o.exclude); } catch (e) { out.tree_dirty = null; }
  try {
    const r = _git(['branch', '-r', '--contains', 'HEAD'], root);
    out.tree_on_remote = !!r && r.split('\n').some((l) => l.trim() && !/^origin\/HEAD/.test(l.trim()));
  } catch (e) { out.tree_on_remote = null; }

  const d = lastDeploy(o.deployLog);
  out.last_deploy_sha = d.sha;
  out.last_deploy_at = d.at;

  if (root === TREE_ROOT) _cache = { at: now, val: out };
  return out;
}

function _resetCache() { _cache = { at: 0, val: null }; }

module.exports = { treeFacts, lastDeploy, dirtyCount, DIRTY_EXCLUDE, TREE_ROOT, DEPLOY_LOG, CACHE_MS, _resetCache };
