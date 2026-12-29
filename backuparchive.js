'use strict';
// backuparchive.js — أرشيف يومي واحد: قاعدة البيانات + ملفات المستندات (files/).
// قرار main 2026-12-18: بديل بروتوكول «مانيفست + أجزاء» اللي عمره ما اشتغل.
//   • ملف واحد في اليوم، مفيش أجزاء ومفيش مانيفست.
//   • بيتحقق محليًا قبل أي حاجة: القاعدة تفتح وتعدّي integrity_check، وملفات files/ تتعدّ.
//   • يتشفّر بالمفتاح العام (نفس مفتاح النسخة الليلية) — ممنوع ملف قاعدة غير مشفر يطلع من السيرفر.
//   • sha256 على الملف المشفّر هو اللي بيتقارن بعد التنزيل.
//   • ٧ نسخ، الأقدم بيتشال بعد ما الثامنة تتأكد.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const D = require('./db');
// 2026-12-22: عدّاد الصفوف في الميتاداتا — إثبات الكمال من غير مفتاح
const AM = require('./archivemeta');
const KEEP = 7;
const DIR = path.join(D.DATA_DIR, 'backups-archive');
const LATEST = path.join(DIR, 'latest.json');

function stampCairo() {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const p = {}; for (const x of f.formatToParts(new Date())) p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}${p.minute}`, ss: `${p.second}` };
}

// بند ARCHIVE-NAME-COLLISION (2026-12-25): الاسم القديم dz-<يوم>-<ساعةدقيقة> كان بيدي نفس الاسم
// لنسختين في نفس الدقيقة، والكتابة العادية بتدوس على الأولى في السكوت — نسخة احتياطية تضيع.
// دلوقتي: dz-<YYYYMMDD>-<HHMM>-<6hex> وبيتحجز بـwx (exclusive) قبل أي كتابة، فالتصادم بيفشل بصوت عالي.
function reserveName(day, hm) {
  const compact = String(day).replace(/-/g, '');
  for (let i = 0; i < 5; i++) {
    const name = `dz-${compact}-${hm}-${crypto.randomBytes(3).toString('hex')}.dzbk`;
    try { const fd = fs.openSync(path.join(DIR, name), 'wx', 0o600); return { name, fd }; }
    catch (e) {
      if (e && e.code === 'EEXIST') { try { D.audit('النظام', 'backup_archive_name_collision', 'settings', name, { why: 'EEXIST' }); } catch (e2) {} continue; }
      throw e;
    }
  }
  throw new Error('اسم الأرشيف اتصادم ٥ مرات — مبنيش أرشيف بدل ما أكتب فوق واحد');
}

// بيطلع اليوم+الساعة/الدقيقة من اسم أرشيف، بالصيغتين (القديمة والجديدة)
function stampOf(name) {
  let m = /^dz-(\d{4})-(\d{2})-(\d{2})-(\d{4})/.exec(String(name || ''));
  if (m) return { day: m[1] + m[2] + m[3], hm: m[4] };
  m = /^dz-(\d{4})(\d{2})(\d{2})-(\d{4})/.exec(String(name || ''));
  if (m) return { day: m[1] + m[2] + m[3], hm: m[4] };
  return null;
}

// حارس قراءة: ملفين لنفس الدقيقة أو نفس البصمة = تحذير مسجّل، مش صمت
function scanDuplicates() {
  let fl = [];
  try { fl = fs.readdirSync(DIR).filter((f) => /^dz-.*\.dzbk$/.test(f)).sort(); } catch (e) { return { sameMinute: [], sameHash: [] }; }
  const byMinute = new Map(), bySize = new Map();
  for (const f of fl) {
    const st = stampOf(f);
    if (st) { const k = st.day + '-' + st.hm; if (!byMinute.has(k)) byMinute.set(k, []); byMinute.get(k).push(f); }
    try { const sz = fs.statSync(path.join(DIR, f)).size; if (!bySize.has(sz)) bySize.set(sz, []); bySize.get(sz).push(f); } catch (e) {}
  }
  const sameMinute = [...byMinute.values()].filter((a) => a.length > 1);
  const sameHash = [];
  for (const group of bySize.values()) {
    if (group.length < 2) continue;
    const h = new Map();
    for (const f of group) {
      try { const s = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, f))).digest('hex'); if (!h.has(s)) h.set(s, []); h.get(s).push(f); } catch (e) {}
    }
    for (const a of h.values()) if (a.length > 1) sameHash.push(a);
  }
  return { sameMinute, sameHash };
}
function audit(ok, name, detail) { try { D.audit('النظام', ok ? 'backup_archive_built' : 'backup_archive_failed', 'settings', name || 'archive', detail || {}); } catch (e) {} }

// ٢٥ ديسمبر ٢٠٢٦ (ARCHIVE-NAME-COLLISION): الاسم كان `dz-<يوم>-<ساعة:دقيقة>`، فنسختين في نفس الدقيقة
// التانية بتكتب على الأولى — والأسوأ إن ده بيعدّي في سكوت: النسخة «نجحت» والملف القديم راح.
// دلوقتي الاسم بيتأكد إنه مش موجود قبل الاستخدام، ولو موجود بياخد لاحقة -2 · -3 …
function archiveName(dir, day, hm) {
  const base = `dz-${day}-${hm}`;
  for (let i = 1; i < 1000; i++) {
    const n = i === 1 ? base + '.dzbk' : base + '-' + i + '.dzbk';
    let exists = false;
    try { exists = fs.existsSync(path.join(dir, n)); } catch (e) { exists = false; }
    if (!exists) return n;
  }
  return base + '-' + Date.now() + '.dzbk';
}

function latest() {
  try { return JSON.parse(fs.readFileSync(LATEST, 'utf8')); } catch (e) { return null; }
}

function prune() {
  const fl = fs.readdirSync(DIR).filter((f) => /^dz-.*\.dzbk$/.test(f)).sort();
  let removed = 0;
  while (fl.length > KEEP) { const f = fl.shift(); try { fs.unlinkSync(path.join(DIR, f)); removed++; } catch (e) {} }
  return removed;
}

// ٢٥ ديسمبر ٢٠٢٦ (BACKUP-SILENT-SOURCE-SKIP) — استُرجع بعد ما دمج proof-builds-batch2 شال التعريف وخلّى التصدير بس
// (خطأ حل hunk: التصدير اتحل والتعريف ضاع ⇒ require('./backuparchive') كان بيرمي ReferenceError).
function sourceManifest(list) {
  return (list || []).map((x) => {
    const p = String((x && x.path) || '');
    let ok = false, why = 'المسار مش موجود';
    try { ok = !!p && fs.existsSync(p); if (ok) why = null; } catch (e) { ok = false; why = 'تعذر الفحص: ' + String((e && e.message) || e).slice(0, 80); }
    return { key: String((x && x.key) || ''), path: p, included: ok, reason: why };
  });
}

// بناء الأرشيف. بيرجع { ok, name, sha256, bytes, files, tables } أو { ok:false, error }
async function build(by, opts) {
  opts = opts || {};
  const SRC_DB = opts.srcDb || path.join(D.DATA_DIR, 'app.db');
  const SRC_FILES = opts.srcFiles || path.join(D.DATA_DIR, 'files');
  const SRC_APP = opts.srcApps || process.env.DZ_APP_BUILD_DIR || path.join(__dirname, 'public', 'apps');
  const { day, hm } = stampCairo();
  let name = null, fd = -1, written = false;
  const tmp = fs.mkdtempSync(path.join(D.DATA_DIR, 'archive-tmp-'));
  try {
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    const r0 = reserveName(day, hm); name = r0.name; fd = r0.fd;   // الاسم محجوز قبل أي كتابة
    // 1) نسخة القاعدة
    const dbCopy = path.join(tmp, 'app.db');
    const { DatabaseSync } = require('node:sqlite');
    const s = new DatabaseSync(SRC_DB, { readOnly: true });
    try { s.exec("VACUUM INTO '" + dbCopy.replace(/'/g, "''") + "'"); } finally { s.close(); }
    const v = new DatabaseSync(dbCopy, { readOnly: true });
    let tables = 0, integrity = '?', rows = {};
    try { rows = AM.countKeyTables(v); } catch (e) { rows = {}; }
    try { integrity = String((v.prepare('PRAGMA integrity_check').get() || {}).integrity_check || '?'); tables = v.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table'").get().c; } finally { v.close(); }
    if (integrity !== 'ok') { audit(false, name, { why: 'integrity=' + integrity }); return { ok: false, error: 'integrity=' + integrity }; }
    // 2) الملفات
    const filesDir = SRC_FILES;
    let files = 0, filesBytes = 0;
    if (fs.existsSync(filesDir)) {
      for (const f of fs.readdirSync(filesDir)) { try { const st = fs.statSync(path.join(filesDir, f)); if (st.isFile()) { files++; filesBytes += st.size; } } catch (e) {} }
    }
    // 3) tar.gz (بدون أدوات خارجية غير tar المتاح على الاستضافة)
    const tarPath = path.join(tmp, 'archive.tar.gz');
    const args = ['-czf', tarPath, '-C', tmp, 'app.db'];
    // ٢٥ ديسمبر ٢٠٢٦: المصادر المفقودة تتسجل في sources.json جوه الأرشيف وفي latest.json — مش تختفي في صمت
    const sources = sourceManifest([{ key: 'files', path: filesDir }, { key: 'apps', path: SRC_APP }]);
    const hasFiles = !!(sources.find((x) => x.key === 'files') || {}).included;
    const hasApp = !!(sources.find((x) => x.key === 'apps') || {}).included;
    if (hasFiles) args.push('-C', path.dirname(filesDir), path.basename(filesDir));
    if (hasApp) args.push('-C', path.dirname(SRC_APP), path.basename(SRC_APP));
    fs.writeFileSync(path.join(tmp, 'sources.json'), JSON.stringify(sources, null, 1));
    args.push('-C', tmp, 'sources.json');
    execFileSync('tar', args, { stdio: 'ignore' });
    const raw = fs.readFileSync(tarPath);
    // 4) تشفير بالمفتاح العام
    const BK = require('./bkcrypto');
    const kp = require('./bkkeypair').activeKey();
    if (!kp) { audit(false, name, { why: 'no_keypair' }); return { ok: false, error: 'مفيش مفتاح نسخة مفعّل — الأرشيف بيتشفر قبل ما يطلع من السيرفر' }; }
    const fileKey = crypto.randomBytes(32);
    const { kid, wrapped } = require('./bkkeypair').wrapKey(fileKey);
    const enc = BK.encryptKey(raw, fileKey, kid, wrapped);
    fileKey.fill(0);
    const out = path.join(DIR, name);
    try { fs.writeSync(fd, enc); fs.fsyncSync(fd); written = true; } finally { try { fs.closeSync(fd); } catch (e) {} fd = -1; }
    const sha256 = crypto.createHash('sha256').update(enc).digest('hex');
    const meta = { name, sha256, bytes: enc.length, raw_bytes: raw.length, tables, rows, files, files_bytes: filesBytes, kid, at: new Date().toISOString(), by: by || 'auto', sources, sources_skipped: sources.filter((x) => !x.included).map((x) => x.key) };
    fs.writeFileSync(LATEST, JSON.stringify(meta) + '\n', { mode: 0o600 });
    const removed = prune();
    // حارس القراءة: نفس الدقيقة/نفس البصمة = تحذير في التدقيق
    try { const dup = scanDuplicates(); if (dup.sameMinute.length || dup.sameHash.length) D.audit('النظام', 'backup_archive_duplicate_warn', 'settings', name, dup); } catch (e) {}
    audit(true, name, { bytes: enc.length, sha256, tables, rows, files, removed, sources_skipped: meta.sources_skipped });
    return Object.assign({ ok: true, removed }, meta);
  } catch (e) {
    try { if (fd >= 0) { fs.closeSync(fd); fd = -1; } } catch (e2) {}
    // لو الاسم اتحجز والكتابة ما كملتش: نشيل الملف الفاضي عشان ما يبقاش أرشيف وهمي
    try { if (name && !written) fs.unlinkSync(path.join(DIR, name)); } catch (e2) {}
    audit(false, name, { why: String((e && e.message) || e).slice(0, 180) });
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
    try { if (fd >= 0) fs.closeSync(fd); } catch (e) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  }
}


// 2026-12-18: مفيش cron على الاستضافة، فالتشغيل اليومي بيتحقق من نفسه كل فترة:
// لو عدّت الساعة المطلوبة (القاهرة) ومفيش أرشيف تاريخ النهاردة -> يبنيه.
// المؤقت بيموت مع restart، بس أول فحص بعد الريستارت بيلاقي النهاردة ناقص فيبنيه.
const DAILY_HOUR = Number(process.env.DZ_ARCHIVE_HOUR || 3);
function cairoParts() {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false });
  const o = {}; for (const x of f.formatToParts(new Date())) o[x.type] = x.value;
  return { date: o.year + '-' + o.month + '-' + o.day, hour: Number(o.hour) };
}
async function dailyTick() {
  try {
    const p2 = cairoParts();
    const m = latest();
    const nm = String((m && m.name) || '');
    // الصيغة القديمة dz-YYYY-MM-DD-... والجديدة dz-YYYYMMDD-... — الاتنين «النهاردة»
    const todays = !!nm && (nm.indexOf('dz-' + p2.date) === 0 || nm.indexOf('dz-' + p2.date.replace(/-/g, '')) === 0);
    if (todays) return { built: false, reason: 'exists', name: m.name };
    if (p2.hour < DAILY_HOUR) return { built: false, reason: 'too-early', hour: p2.hour };
    const r = await build('cron-daily');
    return { built: !!(r && r.ok), reason: r && r.ok ? 'built' : 'build-failed', name: r && r.name, error: r && r.error };
  } catch (e) { return { built: false, reason: 'error', error: e.message }; }
}

// قرار main 2026-12-25: تصادم اسم واحد = إشارة عادية، لكن اتنين في ٢٤ ساعة = مش صدفة، ده كرون مكرر.
// العلم ده بيقراه /api/health ويطلع تحذير ظاهر.
function collisionAlert() {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const c = D.db.prepare("SELECT count(*) c FROM audit WHERE action='backup_archive_name_collision' AND at >= ?").get(since).c;
    return { count: Number(c) || 0, alert: Number(c) >= 2 };
  } catch (e) { return { count: 0, alert: false, error: String((e && e.message) || e).slice(0, 120) }; }
}

module.exports = { build, latest, dailyTick, scanDuplicates, stampOf, collisionAlert,
  sourceManifest, archiveName, reserveName, DIR, KEEP };   // reserveName: الدالة المستخدمة فعليًا في build (حجز wx) — مصدّرة للفحص   // اتحاد: proof-builds-batch2 (archiveName/sourceManifest) + HEAD (scanDuplicates/stampOf/collisionAlert)

// مسار HTTP: نفس توكن الكرون (ملف 600 جوه مجلد البيانات). POST يبني، GET ينزّل آخر أرشيف.
function _token() { try { return require('./nightly').tickToken(); } catch (e) { try { return fs.readFileSync(path.join(D.DATA_DIR, 'keys', 'tick.token'), 'utf8').trim(); } catch (e2) { return ''; } } }
async function route({ req, res, send, method }) {
  const want = _token();
  let got = String(req.headers['x-backup-token'] || '');
  if (!got) { try { got = new URL(req.url, 'http://x').searchParams.get('token') || ''; } catch (e) {} }
  if (!want || got !== want) return send(res, 403, { error: 'غير مصرح' });
  if (method === 'POST') { const r = await build('cron'); return send(res, r.ok ? 200 : 500, r); }
  if (method === 'GET') {
    const m = latest();
    if (!m) return send(res, 404, { error: 'مفيش أرشيف بعد' });
    const p = path.join(DIR, m.name);
    if (!fs.existsSync(p)) return send(res, 404, { error: 'الأرشيف مسجَّل وغير موجود على القرص' });
    const st = fs.statSync(p);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store', 'X-Backup-Sha256': m.sha256, 'X-Backup-Name': m.name, 'Content-Disposition': 'attachment; filename="' + m.name + '"' });
    return fs.createReadStream(p).pipe(res);
  }
  return send(res, 405, { error: 'method' });
}
module.exports.route = route;
