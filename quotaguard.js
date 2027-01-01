'use strict';
// ============================================================================
// حارس الحصة — عند ٨٥٪ ينضّف مخلفات التيست القديمة
//   ممنوع يمسح: أي نسخة احتياطية، أي كود منشور، أي داتا، أي ووركتري مسجّل.
//   بيمسح بس: restore-drill-* و gate-* الأقدم من المهلة، وكلونات wt-* مش مسجّلة
//   في git worktree list (ونضيفة ومدفوعة)، ولوجات /tmp/*.log الأقدم من يوم.
// ============================================================================
// 2026-12-22 (أمر محمد 221884181): إصلاحان.
//   (١) القياس كان بيجمع st_size وبيتبع السيملينكات، فكان بيعدّ node_modules
//       المتسيملنك في كل ووركتري مرة لكل مسار، وبيقرا ١٢٠–١٤٠٪ بدل ٨٥٪.
//       بقى يجمع الكتلة الحقيقية st_blocks*512، بلا تتبّع سيملينك، والهارد-لينك
//       بيتعدّ مرة واحدة (dev:ino) — نفس طريقة du.
//   (٢) النطاق كان restore-drill-* و gate-* بس، واللي بيكبر فعلًا هو الووركتريز
//       و work و /tmp. اتوسّع بالنوع ده بس، وكل مسح بيتكتب في اللوج بالمسار والحجم.
//   حدود الإنذار ما اتغيّرتش: ٨٥٪ تشغيل، ٩٢٪ down، ١٠٢ جيجا.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const TEST_ROOT = '/home/u203575446/domains/test.diziel.app';
const WORK_ROOT = '/home/u203575446/work';
const TMP_ROOT = '/tmp';
const DEFAULT_TRIGGER = 85;   // ٪ من الحصة
const QUOTA_GB = 102;

// ممنوع تُلمس بأي حال — أسماء محمية بقرار
const KEEP_NAMES = new Set([
  'private-backups-diziel', 'nodejs', 'ops-data', 'backups', 'backups-protected',
  'backups-archive', 'arch', 'ts-work', 'prod6b', 'proddata-relA', 'wt-c51', 'wt-merge-integ-1222',
]);
// 2026-12-25: الاستثناء بقى بالقايمة مش بالاسم. النسخ الشرعية بس هي المحمية،
// ومجلدات النسخ بتتعدّ وتتبلّغ (تحذير) — مش بتتمسح.
const PROTECTED_DIRS = new Set([
  'private-backups-diziel', 'nodejs', 'ops-data', 'backups', 'backups-protected', 'backups-archive',
  'arch', 'ts-work', 'prod6b', 'proddata-relA', 'wt-c51', 'wt-merge-integ-1222',
]);
// أسماء النسخ الشرعية الفعلية (سلسلة الليلية + أرشيف اليوم)
const PROTECTED_RE = /^(Diziel-backup-auto-\d{4}-\d\d-\d\d-\d{4}\.(dzbk|zip)|dz-\d{4}-\d\d-\d\d-\d{4}\.dzbk)$/;
function isProtectedName(name) {
  const n = String(name || '');
  if (PROTECTED_DIRS.has(n)) return true;
  if (PROTECTED_RE.test(n)) return true;                 // النسخ الشرعية بالاسم الدقيق
  if (/^proddata-/.test(n)) return true;
  if (/\.(db|dzbk)$/i.test(n)) return true;              // الداتابيز والنسخ المشفرة
  return false;                                          // ← أي اسم تاني (فيه backup أو لأ) قابل للفحص
}

function pctOf(usedGb, quotaGb) { return quotaGb > 0 ? (usedGb * 100) / quotaGb : 0; }

function isCleanable(name, ageMin, minAge) {
  if (isProtectedName(name)) return false;
  if (!/^(restore-drill-|gate-)/.test(String(name))) return false;
  return ageMin >= minAge;
}

// القياس الحقيقي: st_blocks*512، بلا تتبّع سيملينك، وهارد-لينك مرة واحدة
function realBytes(root) {
  let total = 0;
  const seen = new Set();
  const walk = (d) => {
    let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const x of list) {
      const q = path.join(d, x.name);
      let st; try { st = fs.lstatSync(q); } catch (e) { continue; }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) { walk(q); total += Number(st.blocks || 0) * 512; continue; }
      const key = st.dev + ':' + st.ino;
      if (seen.has(key)) continue;
      seen.add(key);
      total += Number(st.blocks || 0) * 512;
    }
  };
  walk(root);
  return total;
}

// كل الملفات المفتوحة دلوقتي — مجلد فيه أي مقبض مفتوح مايتمسحش
function openPaths() {
  const out = new Set();
  let pids = []; try { pids = fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x)); } catch (e) { return out; }
  for (const pid of pids) {
    let fds = []; try { fds = fs.readdirSync('/proc/' + pid + '/fd'); } catch (e) { continue; }
    for (const fd of fds) { try { out.add(fs.readlinkSync('/proc/' + pid + '/fd/' + fd)); } catch (e) { } }
  }
  return out;
}
function isBusy(set, dir) {
  if (!set || !set.size) return false;
  const d = path.resolve(dir);
  for (const p of set) if (p === d || p.startsWith(d + '/')) return true;
  return false;
}

// الووركتريز المسجّلة — لو القراءة فشلت، نرجع null وبنمنع مسح أي كلون (فشل مقفول)
function registeredWorktrees(mainRepo) {
  try {
    const out = execFileSync('git', ['-C', mainRepo, 'worktree', 'list', '--porcelain'],
      { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] });
    const set = new Set();
    for (const line of out.split('\n')) if (line.startsWith('worktree ')) set.add(path.resolve(line.slice(9).trim()));
    if (!set.size) return null;
    return set;
  } catch (e) { return null; }
}

// الكلون نضيف؟ (نتجاهل node_modules وأي مسار مش متتبَّع جوه بايلد)
function isClean(dir) {
  try {
    const out = execFileSync('git', ['-C', dir, 'status', '--porcelain'],
      { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] });
    const lines = out.split('\n').map((l) => l.trim()).filter(Boolean)
      .filter((l) => !/\bnode_modules\b/.test(l));
    return lines.length === 0;
  } catch (e) { return false; }
}

// الكوميت الحالي موجود على ريموت؟ (يعني الشغل مش هيضيع)
function isPushed(dir) {
  try {
    const out = execFileSync('git', ['-C', dir, 'for-each-ref', '--contains', 'HEAD', '--format=%(refname)', 'refs/remotes'],
      { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\n').map((s) => s.trim()).filter(Boolean).length > 0;
  } catch (e) { return false; }
}

const LOG_FILE = '/home/u203575446/private-backups-diziel/quota-guard.log';
// عدّاد بصمة النسخ — قراءة فقط، بيتنادى من tick()
const BACKUP_ROOTS = [
  '/home/u203575446/private-backups-diziel',
  '/home/u203575446/domains/dashboard.diziel.app/ops-data/backups',
  '/home/u203575446/domains/dashboard.diziel.app/ops-data/backups-protected',
  '/home/u203575446/domains/dashboard.diziel.app/ops-data/backups-archive',
  '/home/u203575446/domains/test.diziel.app/ops-data/backups',
  '/home/u203575446/domains/test.diziel.app/ops-data/backups-protected',
  '/home/u203575446/domains/test.diziel.app/private-backups-diziel',
  '/home/u203575446/.cagefs/tmp/diziel-archive',
];
function backupFootprint() {
  const rows = []; let total = 0;
  for (const r of BACKUP_ROOTS) { let mb = 0; try { mb = Math.round(realBytes(r) / 1048576); } catch (e) { mb = 0; } rows.push({ path: r, mb }); total += mb; }
  const rec = { at: new Date().toISOString(), total_mb: total, rows };
  try { fs.appendFileSync(LOG_FILE, 'BACKUP-FOOTPRINT ' + total + 'MB ' + rows.map((x) => x.path.split('/').slice(-2).join('/') + '=' + x.mb).join(' . ') + '\n'); } catch (e) {}
  return rec;
}

const DEFAULT_STATE_FILE = path.join(__dirname, '..', 'ops-data', 'quota-state.json');
function audit(rec, logFile) { try { fs.appendFileSync(logFile || LOG_FILE, JSON.stringify(rec) + '\n'); } catch (e) { } }
// 2026-12-22 (قاعدة محمد 221862580): الووركتري مايتمسحش بحارس أوتوماتيك — بيتبلّغ عنه بس.
// بنكتب سطر RECLAIMABLE في اللوج وفي quota-state.json عشان يبقى مادة صف أمر و«موافق».
function reportReclaimable(list, logFile, stateFile) {
  if (!list || !list.length) return;
  const mb = list.reduce((z, x) => z + (Number(x.mb) || 0), 0);
  const line = 'RECLAIMABLE ' + list.length + ' clones ' + mb + ' MB — ' + list.map((x) => x.name + '=' + x.mb + 'MB').join(' · ');
  try { fs.appendFileSync(logFile || LOG_FILE, line + '\n'); } catch (e) { }
  try {
    const f = stateFile || DEFAULT_STATE_FILE;
    if (!fs.existsSync(path.dirname(f))) return;
    let cur = {}; try { cur = JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch (e) { cur = {}; }
    cur.reclaimable = { clones: list.length, mb: mb, items: list.map((x) => ({ name: x.name, path: x.path, mb: x.mb })), at: new Date().toISOString() };
    fs.writeFileSync(f, JSON.stringify(cur));
  } catch (e) { }
}

function mbOf(dir) { try { return Math.round(realBytes(dir) / 1048576); } catch (e) { return 0; } }

// مسح آمن: كل حالة بتتسجل، وأي رفض بيتسجل كمان
function removeDir(p, rec, logFile, dry) {
  const mb = mbOf(p);
  if (dry) {
    audit(Object.assign({ at: new Date().toISOString(), action: 'would_remove', path: p, mb: mb }, rec), logFile);
    return mb;
  }
  try {
    fs.rmSync(p, { recursive: true, force: true });
    audit(Object.assign({ at: new Date().toISOString(), action: 'removed', path: p, mb: mb }, rec), logFile);
    return mb;
  } catch (e) {
    audit(Object.assign({ at: new Date().toISOString(), action: 'remove_failed', path: p, mb: mb, error: String((e && e.message) || e).slice(0, 120) }, rec), logFile);
    return 0;
  }
}

function sweep(root, now, minAgeDrill, minAgeGate, opts) {
  const o = opts || {};
  const logFile = o.logFile;
  const busy = o.busy || openPaths();
  const t = now || Date.now();
  const dry = !!o.dryRun;
  let removed = 0, freed = 0, would = 0;
  const reclaimable = [];

  // (١) الدريل والبوابة — النطاق القديم، زي ما هو
  let entries = [];
  try { entries = fs.readdirSync(root); } catch (e) { entries = []; }
  for (const name of entries) {
    const p = path.join(root, name);
    let st; try { st = fs.lstatSync(p); } catch (e) { continue; }
    if (!st.isDirectory()) continue;
    const ageMin = (t - st.mtimeMs) / 60000;
    const minAge = name.startsWith('gate-') ? minAgeGate : minAgeDrill;
    if (!isCleanable(name, ageMin, minAge)) continue;
    if (isBusy(busy, p)) { audit({ at: new Date().toISOString(), action: 'skipped_busy', path: p, name: name }, logFile); continue; }
    const reason = name.startsWith('gate-') ? 'نسخة بوابة أقدم من ' + minAge + ' دقيقة' : 'مجلد دريل أقدم من ' + minAge + ' دقيقة';
    const mb = removeDir(p, { kind: 'drill_or_gate', name: name, reason: reason, age_min: Math.round(ageMin) }, logFile, dry);
    if (dry) { would++; freed += mb; }
    else if (!fs.existsSync(p)) { removed++; freed += mb; }
  }

  // (٢) كلونات wt-* مش مسجّلة، نضيفة، ومدفوعة — بس
  if (o.workRoot || o.mainRepo) {
    const wtAge = o.wtAgeMin == null ? 120 : o.wtAgeMin;
    const reg = registeredWorktrees(o.mainRepo);
    if (reg) {
      const roots = Array.from(new Set([root, o.workRoot].filter(Boolean).map((x) => path.resolve(x))));
      for (const base of roots) {
        let list = []; try { list = fs.readdirSync(base); } catch (e) { continue; }
        for (const name of list) {
          if (!/^wt-/.test(name)) continue;
          if (isProtectedName(name)) continue;
          const p = path.join(base, name);
          let st; try { st = fs.lstatSync(p); } catch (e) { continue; }
          if (!st.isDirectory()) continue;
          if (path.resolve(p) === path.resolve(o.mainRepo)) continue;
          if (reg.has(path.resolve(p))) continue;                       // مسجّل = ممنوع
          if (!fs.existsSync(path.join(p, '.git'))) continue;           // مش كلون أصلًا
          const ageMin = (t - st.mtimeMs) / 60000;
          if (ageMin < wtAge) continue;
          if (isBusy(busy, p)) { audit({ at: new Date().toISOString(), action: 'skipped_busy', path: p, name: name }, logFile); continue; }
          if (!isClean(p)) { audit({ at: new Date().toISOString(), action: 'skipped_dirty', path: p, name: name }, logFile); continue; }
          if (!isPushed(p)) { audit({ at: new Date().toISOString(), action: 'skipped_unpushed', path: p, name: name }, logFile); continue; }
          const mb = mbOf(p);
          reclaimable.push({ name: name, path: p, mb: mb, age_min: Math.round(ageMin) });
          audit({ at: new Date().toISOString(), action: 'reclaimable_clone', path: p, name: name, mb: mb, kind: 'unregistered_clone', note: 'مش بيتمسح — محتاج صف أمر وموافقة (قاعدة 221862580)', age_min: Math.round(ageMin) }, logFile);
        }
      }
    } else {
      audit({ at: new Date().toISOString(), action: 'skipped_registry_unreadable', reason: 'git worktree list فشلت — مفيش مسح لكلونات' }, logFile);
    }
  }

  // (٣) لوجات /tmp الأقدم من يوم
  if (o.tmpRoot) {
    const logAge = o.tmpLogAgeMin == null ? 1440 : o.tmpLogAgeMin;
    let list = []; try { list = fs.readdirSync(o.tmpRoot); } catch (e) { list = []; }
    for (const name of list) {
      if (!/\.log$/.test(name)) continue;
      const p = path.join(o.tmpRoot, name);
      let st; try { st = fs.lstatSync(p); } catch (e) { continue; }
      if (!st.isFile()) continue;
      const ageMin = (t - st.mtimeMs) / 60000;
      if (ageMin < logAge) continue;
      if (st.size < (o.tmpLogMinMb == null ? 10 : o.tmpLogMinMb) * 1048576) continue;   // 2026-12-22 (أمر محمد): حد أدنى ١٠ ميجا
      if (isBusy(busy, p)) continue;
      const mb = Math.round(st.size / 1048576);
      if (dry) {
        audit({ at: new Date().toISOString(), action: 'would_remove', path: p, mb: mb, kind: 'tmp_log', name: name, reason: 'لوج /tmp أقدم من ' + Math.round(logAge / 60) + ' ساعة', age_min: Math.round(ageMin) }, logFile);
        would++; freed += mb; continue;
      }
      try {
        fs.unlinkSync(p);
        audit({ at: new Date().toISOString(), action: 'removed', path: p, mb: mb, kind: 'tmp_log', name: name, reason: 'لوج /tmp أقدم من ' + Math.round(logAge / 60) + ' ساعة', age_min: Math.round(ageMin) }, logFile);
        removed++; freed += mb;
      } catch (e) {
        audit({ at: new Date().toISOString(), action: 'remove_failed', path: p, kind: 'tmp_log', error: String((e && e.message) || e).slice(0, 120) }, logFile);
      }
    }
  }

  reportReclaimable(reclaimable, logFile, o.quotaStateFile);
  const rec = { reclaimable_count: reclaimable.length, reclaimable_mb: reclaimable.reduce((z, x) => z + x.mb, 0), reclaimable: reclaimable };
  if (dry) return Object.assign({ removed: 0, would_remove: would, freed_mb: freed, dry_run: true }, rec);
  return Object.assign({ removed: removed, freed_mb: freed }, rec);
}

function shouldClean(usedGb, quotaGb, triggerPct) {
  return pctOf(usedGb, quotaGb) >= (triggerPct == null ? DEFAULT_TRIGGER : triggerPct);
}

function dirGb(dir) { return realBytes(dir) / 1073741824; }

function tick(opts) {
  const o = opts || {};
  const root = o.root || TEST_ROOT;
  const quota = o.quotaGb || QUOTA_GB;
  const used = o.usedGb != null ? o.usedGb : dirGb(o.home || '/home/u203575446');
  const pct = pctOf(used, quota);
  const bf = (o.backupFootprint === false) ? null : backupFootprint();
  const reasons = [];
  const acctdel = bf && bf.rows.find((r) => /account-deletions$/.test(r.path));
  if (acctdel && acctdel.mb > 2048) reasons.push('acctdel:>2G');
  const _bfTail = { backup_mb: bf ? bf.total_mb : null, acctdel_mb: acctdel ? acctdel.mb : null, reasons };
  if (!shouldClean(used, quota, o.triggerPct)) return Object.assign({ cleaned: false, pct: Math.round(pct * 10) / 10, used: Math.round(used * 10) / 10 }, _bfTail);
  const r = sweep(root, Date.now(), o.drillAgeMin == null ? 60 : o.drillAgeMin, o.gateAgeMin == null ? 360 : o.gateAgeMin, {
    workRoot: o.workRoot === undefined ? WORK_ROOT : o.workRoot,
    tmpRoot: o.tmpRoot === undefined ? TMP_ROOT : o.tmpRoot,
    mainRepo: o.mainRepo === undefined ? path.join(root, 'nodejs') : o.mainRepo,
    wtAgeMin: o.wtAgeMin, tmpLogAgeMin: o.tmpLogAgeMin, tmpLogMinMb: o.tmpLogMinMb, logFile: o.logFile, busy: o.busy, dryRun: o.dryRun,
    quotaStateFile: o.quotaStateFile,
  });
  const tail = Object.assign({ reclaimable_count: r.reclaimable_count, reclaimable_mb: r.reclaimable_mb }, _bfTail);
  if (o.dryRun) return Object.assign({ cleaned: false, dry_run: true, pct: Math.round(pct * 10) / 10, used: Math.round(used * 10) / 10, would_remove: r.would_remove, freed_mb: r.freed_mb }, tail);
  return Object.assign({ cleaned: true, pct: Math.round(pct * 10) / 10, used: Math.round(used * 10) / 10, removed: r.removed, freed_mb: r.freed_mb }, tail);
}

module.exports = {
  tick, sweep, shouldClean, pctOf, isCleanable, TEST_ROOT, QUOTA_GB, LOG_FILE,
  realBytes, dirGb, openPaths, isBusy, registeredWorktrees, isClean, isPushed, isProtectedName, KEEP_NAMES, backupFootprint, BACKUP_ROOTS, PROTECTED_DIRS,
  reportReclaimable, DEFAULT_STATE_FILE,
};
