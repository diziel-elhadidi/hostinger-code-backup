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
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = {}; for (const x of f.formatToParts(new Date())) p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}${p.minute}` };
}
function audit(ok, name, detail) { try { D.audit('النظام', ok ? 'backup_archive_built' : 'backup_archive_failed', 'settings', name || 'archive', detail || {}); } catch (e) {} }

function latest() {
  try { return JSON.parse(fs.readFileSync(LATEST, 'utf8')); } catch (e) { return null; }
}

function prune() {
  const fl = fs.readdirSync(DIR).filter((f) => /^dz-.*\.dzbk$/.test(f)).sort();
  let removed = 0;
  while (fl.length > KEEP) { const f = fl.shift(); try { fs.unlinkSync(path.join(DIR, f)); removed++; } catch (e) {} }
  return removed;
}

// ٢٢ ديسمبر (BACKUP-SILENT-SOURCE-SKIP): الأرشيف كان بيسكت عن أي مصدر مفقود —
// if (fs.existsSync(filesDir)) وخلاص. لو ops-data/files اختفى، النسخة تطلع ناقصة وسليمة الشكل.
// دلوقتي كل مصدر بيتسجل في latest.json بحالته، والمصدر المتوقع الغايب = INCOMPLETE مش ok.
// public/apps مصدر اختياري معلن (builds مش داتا) — غيابه مش نقص.
const SOURCES = [
  { name: 'db', optional: false, pick: (o) => o.srcDb || path.join(D.DATA_DIR, 'app.db'), note: 'قاعدة البيانات' },
  { name: 'files', optional: false, pick: (o) => o.srcFiles || path.join(D.DATA_DIR, 'files'), note: 'مستندات التشغيل' },
  { name: 'apps', optional: true, pick: (o) => o.srcApps || process.env.DZ_APP_BUILD_DIR || path.join(__dirname, 'public', 'apps'), note: 'builds التطبيقات — مش داتا' },
];

function sizeOf(p) {
  try {
    const st = fs.statSync(p);
    if (st.isFile()) return st.size;
    let b = 0;
    for (const f of fs.readdirSync(p)) { try { const s2 = fs.statSync(path.join(p, f)); if (s2.isFile()) b += s2.size; } catch (e) { /* عنصر مقفول */ } }
    return b;
  } catch (e) { return null; }
}

// قايمة المصادر اللي اتقرت واللي ملقاهاش — بتتكتب في الميتاداتا
function collectSources(opts) {
  const o = opts || {};
  return SOURCES.map((s) => {
    const p = s.pick(o);
    const bytes = sizeOf(p);
    return { name: s.name, path: p, bytes: bytes == null ? 0 : bytes, present: bytes != null, optional: !!s.optional, note: s.note || null };
  });
}

// بناء الأرشيف. بيرجع { ok, name, sha256, bytes, files, tables, sources, status } أو { ok:false, error }
async function build(by, opts) {
  opts = opts || {};
  const SRC_DB = opts.srcDb || path.join(D.DATA_DIR, 'app.db');
  const SRC_FILES = opts.srcFiles || path.join(D.DATA_DIR, 'files');
  const SRC_APP = opts.srcApps || process.env.DZ_APP_BUILD_DIR || path.join(__dirname, 'public', 'apps');
  const { day, hm } = stampCairo();
  const name = `dz-${day}-${hm}.dzbk`;
  const tmp = fs.mkdtempSync(path.join(D.DATA_DIR, 'archive-tmp-'));
  try {
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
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
    // المصادر بحالتها: المتوقع الغايب = INCOMPLETE (النسخة تطلع، بس مايتقالش عليها سليمة)
    const sources = collectSources({ srcDb: SRC_DB, srcFiles: SRC_FILES, srcApps: SRC_APP });
    const missing = sources.filter((x) => !x.optional && !x.present).map((x) => x.name);
    const status = missing.length ? 'INCOMPLETE' : 'ok';
    // 3) tar.gz (بدون أدوات خارجية غير tar المتاح على الاستضافة)
    const tarPath = path.join(tmp, 'archive.tar.gz');
    const args = ['-czf', tarPath, '-C', tmp, 'app.db'];
    if (fs.existsSync(filesDir)) args.push('-C', path.dirname(filesDir), path.basename(filesDir));
    if (fs.existsSync(SRC_APP)) args.push('-C', path.dirname(SRC_APP), path.basename(SRC_APP));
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
    fs.writeFileSync(out, enc, { mode: 0o600 });
    const sha256 = crypto.createHash('sha256').update(enc).digest('hex');
    const meta = { name, sha256, bytes: enc.length, raw_bytes: raw.length, tables, rows, files, files_bytes: filesBytes, sources, status, missing, kid, at: new Date().toISOString(), by: by || 'auto' };
    fs.writeFileSync(LATEST, JSON.stringify(meta) + '\n', { mode: 0o600 });
    const removed = prune();
    audit(status === 'ok', name, { bytes: enc.length, sha256, tables, rows, files, removed, status, missing });
    if (missing.length) {
      // سطر SOURCE_MISSING في اللوج: النسخة اتولدت، بس مصدر متوقع كان غايب
      try {
        fs.appendFileSync(path.join(D.DATA_DIR, 'nightly-proof.log'), JSON.stringify({ at: new Date().toISOString(), name, status: 'INCOMPLETE', source_missing: missing, sources }) + '\n');
      } catch (e) { /* اللوج مش حرج */ }
    }
    return Object.assign({ ok: true, removed }, meta);
  } catch (e) {
    audit(false, name, { why: String((e && e.message) || e).slice(0, 180) });
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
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
    const todays = m && String(m.name || '').indexOf('dz-' + p2.date) === 0;
    if (todays) return { built: false, reason: 'exists', name: m.name };
    if (p2.hour < DAILY_HOUR) return { built: false, reason: 'too-early', hour: p2.hour };
    const r = await build('cron-daily');
    return { built: !!(r && r.ok), reason: r && r.ok ? 'built' : 'build-failed', name: r && r.name, error: r && r.error };
  } catch (e) { return { built: false, reason: 'error', error: e.message }; }
}

module.exports = Object.assign({ SOURCES, collectSources, sizeOf }, { build, latest, dailyTick, DIR, KEEP });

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
    if (!fs.existsSync(p)) return send(res, 404, { error: 'الأرشيف مسجّل ومش موجود على القرص' });
    const st = fs.statSync(p);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store', 'X-Backup-Sha256': m.sha256, 'X-Backup-Name': m.name, 'Content-Disposition': 'attachment; filename="' + m.name + '"' });
    return fs.createReadStream(p).pipe(res);
  }
  return send(res, 405, { error: 'method' });
}
module.exports.route = route;
