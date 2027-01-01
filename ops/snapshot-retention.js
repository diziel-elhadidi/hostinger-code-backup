'use strict';
// ops/snapshot-retention.js — سياسة الاحتفاظ بـsnapshots النشر.
// قرار main 2026-12-20: يتشال بعد ١٤ يوم أو لما العدد يعدّي ١٥، الأقدم الأول،
// **بشرط** إن محتواه موجود في تاريخ git على الريموت. اللي مش موجود يفضل ويطلع في التقرير.
// اختبار «موجود على الريموت»: بنحسب git blob hash لكل ملف (نفس اللي git بيحسبه) وبنشوفه
// في كائنات الريبو — الريبو محليًا مرآة للريموت، فالموجود فيه = موجود على الريموت.
// الاستخدام: node ops/snapshot-retention.js [--dry-run] [--max-age-days 14] [--max-count 15]
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const DIR = process.env.SNAP_DIR || '/home/u203575446/private-backups-diziel/deploys';
const REPO = process.env.SNAP_REPO || path.join(__dirname, '..');
const LOG = process.env.SNAP_LOG || '/home/u203575446/private-backups-diziel/snapshot-retention.log';
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const DRY = args.includes('--dry-run');
const MAX_AGE_DAYS = Number(flag('max-age-days', 14));
const MAX_COUNT = Number(flag('max-count', 15));

function blobHash(file) {
  const buf = fs.readFileSync(file);
  return crypto.createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');
}
function repoObjects() {
  const out = execFileSync('git', ['-C', REPO, 'cat-file', '--batch-all-objects', '--batch-check=%(objectname) %(objecttype)'], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  const set = new Set();
  for (const line of out.split('\n')) { const [id, type] = line.split(' '); if (type === 'blob') set.add(id); }
  return set;
}
function walkFiles(dir) {
  const out = [];
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p); else if (e.isFile()) out.push(p);
    }
  }
  return out;
}
function dirSize(dir) { return walkFiles(dir).reduce((s, f) => { try { return s + fs.statSync(f).size; } catch (e) { return s; } }, 0); }

function main() {
  if (!fs.existsSync(DIR)) { console.log('مفيش مجلد snapshots: ' + DIR); return; }
  const snaps = fs.readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => {
    const p = path.join(DIR, e.name);
    return { name: e.name, path: p, mtime: fs.statSync(p).mtimeMs };
  }).sort((a, b) => a.mtime - b.mtime);   // الأقدم الأول
  const now = Date.now();
  const over = Math.max(0, snaps.length - MAX_COUNT);
  const picked = snaps.filter((s, i) => i < over || (now - s.mtime) > MAX_AGE_DAYS * 86400000);
  let objects = null;
  const removed = [], kept = [];
  let freed = 0;
  for (const s of picked) {
    let files;
    try { files = walkFiles(s.path); } catch (e) { kept.push({ ...s, why: 'مقروءش: ' + e.message }); continue; }
    if (!files.length) { kept.push({ ...s, why: 'فاضي' }); continue; }
    if (!objects) objects = repoObjects();
    let missing = 0;
    for (const f of files) {
      let h; try { h = blobHash(f); } catch (e) { missing++; continue; }
      if (!objects.has(h)) missing++;
    }
    const size = dirSize(s.path);
    if (missing === 0) {
      if (!DRY) fs.rmSync(s.path, { recursive: true, force: true });
      removed.push({ name: s.name, size, files: files.length });
      freed += size;
    } else {
      kept.push({ name: s.name, why: missing + ' ملف مش موجود في تاريخ git', size });
    }
  }
  const line = new Date().toISOString() + ' snapshots=' + snaps.length + ' picked=' + picked.length +
    ' removed=' + removed.length + ' freed_mib=' + Math.round(freed / 1048576) + ' kept=' + kept.length + (DRY ? ' DRY_RUN' : '');
  try { fs.appendFileSync(LOG, line + '\n'); } catch (e) {}
  console.log(line);
  for (const k of kept) console.log('  KEPT ' + k.name + ' — ' + k.why + (k.size ? ' (' + Math.round(k.size / 1048576) + ' MiB)' : ''));
  for (const r of removed) console.log('  ' + (DRY ? 'WOULD_REMOVE ' : 'REMOVED ') + r.name + ' — ' + Math.round(r.size / 1048576) + ' MiB, ' + r.files + ' ملف');
}
main();
