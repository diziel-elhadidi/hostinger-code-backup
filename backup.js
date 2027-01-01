'use strict';
// نسخة احتياطية إضافية خارج السيرفر (جوجل درايف): سكريبت في حساب جوجل الخاص بالشركة يسحب النسخة كل يوم بمفتاح خاص ويحفظها في مجلد على درايف.
// السيرفر لا يخزن أي بيانات دخول لجوجل: الاتجاه واحد (درايف يسحب من النظام)، مثل ربط الشيت تمامًا لكن بمفتاح مستقل لأن النسخة فيها كل البيانات.
//   GET  /api/backup-export            بهيدر X-Backup-Key → نسخة كاملة من قاعدة البيانات (gzip) من غير جلسات الدخول المفتوحة
//   GET  /api/backup-export/files      قائمة المرفقات (الاسم المخزن + الحجم)
//   GET  /api/backup-export/file/<stored>   مرفق واحد
//   POST /api/backup-export/ack        { saved, files, folder } السكريبت بيأكد إن النسخة اتحفظت على درايف
//   GET  /api/backup-key | POST (تجديد) | GET /api/backup-script | GET /api/backup-status      لمدير النظام فقط
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto'); const zlib = require('node:zlib'); const { DatabaseSync } = require('node:sqlite');
const D = require('./db');

const _KV = require('./keyvault');
// بند 347 (2026-12-17): المفاتيح برّه DATA_DIR — القراءة بتقع على القديم لحد الترحيل.
const KEY_FILE = _KV.resolveRead(D.DATA_DIR, 'backup-sync.key', 'backup-sync.key').path;
// 2026-12-11: تشفير النسخة على السيرفر قبل ما تطلع — مفتاح مستقل عن مفتاح السحب، ومايتطبعش في أي رسالة
// تنبيه صريح (أمر main 09:33Z): هذا الملف مفتاح أرشيف المزامنة (DZENC1) فقط — لا مفتاح كلمة سر النسخة الليلية.
// كلمة سر النسخة الليلية تُقفل وتُفك في nightly.js بمفتاح <DATA_DIR>/keys/bk.key فقط، ولا أي مسار آخر لها.
const DRIVESYNC_ARCHIVE_KEY_FILE = _KV.resolveRead(D.DATA_DIR, 'backup-enc.key', 'backup-enc.key').path;
function getEncKey(create) {
  try { const b = Buffer.from(fs.readFileSync(DRIVESYNC_ARCHIVE_KEY_FILE, 'utf8').trim(), 'base64'); if (b.length === 32) return b; } catch {}
  if (!create) return null;
  const b = crypto.randomBytes(32); fs.mkdirSync(D.DATA_DIR, { recursive: true }); fs.writeFileSync(DRIVESYNC_ARCHIVE_KEY_FILE, b.toString('base64') + '\n', { mode: 0o600 }); return b;
}
// DZENC1 | iv(12) | tag(16) | ciphertext — AES-256-GCM، فلو بايت واحد اتغيّر الفك بيرفض
function encryptGz(gz) {
  const key = getEncKey(true); const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(gz), c.final()]);
  return Buffer.concat([Buffer.from('DZENC1'), iv, c.getAuthTag(), body]);
} const STATE_FILE = path.join(D.DATA_DIR, 'backup-sync.json'); const FILES_DIR = path.join(D.DATA_DIR, 'files'); const TMP_DIR = path.join(D.DATA_DIR, 'backups');
function getKey(create) {
  try { const k = fs.readFileSync(KEY_FILE, 'utf8').trim(); if (k.length >= 40) return k; } catch {}
  if (!create) return null;
  const k = crypto.randomBytes(36).toString('base64url'); fs.mkdirSync(D.DATA_DIR, { recursive: true }); fs.writeFileSync(KEY_FILE, k + '\n', { mode: 0o600 }); return k;
}
function rotateKey() { try { fs.unlinkSync(KEY_FILE); } catch {} return getKey(true); }
function keyOk(given) {
  const real = getKey(false); if (!real || typeof given !== 'string' || !given) return false;
  const a = crypto.createHash('sha256').update(given).digest(), b = crypto.createHash('sha256').update(real).digest(); return crypto.timingSafeEqual(a, b);
}
let bad = { n: 0, t: 0 };   // حد للمحاولات الخاطئة
const throttled = () => bad.n >= 10 && Date.now() - bad.t < 30 * 60000;
const noteFail = () => { if (Date.now() - bad.t > 30 * 60000) bad.n = 0; bad.n++; bad.t = Date.now(); };
const state = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) || {}; } catch { return {}; } };
const saveState = (patch) => { const s = Object.assign(state(), patch); try { fs.writeFileSync(STATE_FILE, JSON.stringify(s), { mode: 0o600 }); } catch (e) { console.error('backup state:', e.message); } return s; };
const stamp = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-'); };

// لقطة متماسكة من القاعدة (VACUUM INTO) من غير جدول الجلسات، مضغوطة
function snapshot() {
  fs.mkdirSync(TMP_DIR, { recursive: true }); const tmp = path.join(TMP_DIR, `export-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    D.db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`); try { fs.chmodSync(tmp, 0o600); } catch (e) { }
    const x = new DatabaseSync(tmp); try { x.exec('DELETE FROM sessions'); x.exec('VACUUM'); } finally { x.close(); }
    const raw = fs.readFileSync(tmp); return { gz: zlib.gzipSync(raw, { level: 9 }), bytes: raw.length, sha: crypto.createHash('sha256').update(raw).digest('hex') };
  } finally { for (const f of [tmp, tmp + '-wal', tmp + '-shm', tmp + '-journal']) { try { fs.unlinkSync(f); } catch {} } }
}
function fileList() { let names = []; try { names = fs.readdirSync(FILES_DIR); } catch {} const out = []; for (const n of names) { if (!/^[a-f0-9]{32}\.[a-z0-9]{1,8}$/.test(n)) continue; try { const st = fs.statSync(path.join(FILES_DIR, n)); if (st.isFile()) out.push({ name: n, size: st.size }); } catch {} } return out.sort((a, b) => a.name.localeCompare(b.name)); }

// مسارات السحب (قبل تسجيل الدخول: التوثيق بالمفتاح فقط)
async function publicRoute({ req, res, p, method, send, readBody, HttpErr, ip }) {
  if (p[0] !== 'backup-export') return false;
  if (throttled()) throw new HttpErr(429, 'محاولات كثيرة');
  if (!keyOk(req.headers['x-backup-key'])) { noteFail(); throw new HttpErr(401, 'مفتاح النسخ الاحتياطي غير صحيح'); }
  if (method === 'GET' && !p[1]) {
    const s = snapshot(); const enc = encryptGz(s.gz); const name = `diziel-${stamp()}.db.gz.enc`; saveState({ last_pull: new Date().toISOString(), last_bytes: s.bytes, last_gz: enc.length, last_name: name, last_ip: ip || '' }); D.audit('drive-backup', 'backup_export', 'settings', name, { bytes: s.bytes });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': enc.length, 'Content-Disposition': `attachment; filename="${name}"`, 'X-Backup-Name': name, 'X-Backup-Sha256': s.sha, 'X-Backup-Enc': 'aes-256-gcm', 'X-Backup-Bytes': String(s.bytes), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(enc); return true;
  }
  if (method === 'GET' && p[1] === 'files' && !p[2]) return send(res, 200, { files: fileList() }), true;
  if (method === 'GET' && p[1] === 'file' && p[2]) { const n = path.basename(String(p[2])); if (!/^[a-f0-9]{32}\.[a-z0-9]{1,8}$/.test(n)) throw new HttpErr(404, 'غير موجود'); const full = path.join(FILES_DIR, n); if (!fs.existsSync(full)) throw new HttpErr(404, 'غير موجود');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); fs.createReadStream(full).pipe(res); return true; }
  if (method === 'POST' && p[1] === 'ack') { const b = await readBody(req); saveState({ last_ack: new Date().toISOString(), ack_name: String(b.saved || '').slice(0, 80), ack_files: Math.max(0, Math.trunc(+b.files || 0)), ack_missing: Math.max(0, Math.trunc(+b.missing || 0)), ack_folder: String(b.folder || '').slice(0, 120) }); return send(res, 200, { ok: true }), true; }
  throw new HttpErr(404, 'غير موجود');
}
// آخر نسخة ناجحة من النسخة الليلية (الملف المشفّر اللي بيتحفظ على السيرفر وبيتنسخ لدرايف) — مصدر تاني للطزاجة
// 2026-12-20 (DEF-12): التنبيه كان بيقرأ last_ack بتاع سكريبت جوجل درايف المتقاعد، فالنسخ شغالة والتنبيه بيصرخ.
function nightlyState() {
  try {
    // 2026-12-20: السكيما الحقيقية لـbackup_auto فيها (id, enabled, pw_enc, set_by, set_at, last_day, last_at, last_ok, last_note, verify_ok)
    // — مفيش عمود last_success_at، والاستعلام القديم كان بيرمي استثناء ويتخفي في catch فالتنبيه يفضل شغال.
    const r = D.db.prepare('SELECT last_ok,last_at,last_note FROM backup_auto WHERE id=1').get();
    if (!r) return { at: null, name: null };
    const at = r.last_ok === 1 ? (r.last_at || null) : null;
    const nm = at && /^[Dd]iziel-backup-/.test(String(r.last_note || '')) ? String(r.last_note) : null;
    return { at: at || null, name: nm };
  } catch { return { at: null, name: null }; }
}

// حالة النسخ كما يراها مدير النظام (والتنبيه لو النسخ وقف)
function status() {
  const s = state();
  const hours = s.last_ack ? Math.round((Date.now() - Date.parse(s.last_ack)) / 3600000) : null;
  const pullHours = s.last_pull ? Math.round((Date.now() - Date.parse(s.last_pull)) / 3600000) : null;
  const stage = !getKey(false) ? 'no_key' : !s.last_pull ? 'no_pull' : !s.last_ack ? 'pulled_no_ack' : hours > 50 ? 'ack_stale' : 'ok';
  const n = nightlyState(); const nightlyHours = n.at ? Math.round((Date.now() - Date.parse(n.at)) / 3600000) : null;
  const fresh = [hours != null ? { h: hours, src: 'ack' } : null, nightlyHours != null ? { h: nightlyHours, src: 'nightly' } : null].filter(Boolean).sort((a, b) => a.h - b.h)[0] || null;
  return { configured: !!getKey(false), enc: !!getEncKey(false), stage, last_pull: s.last_pull || null, pull_hours: pullHours, last_ack: s.last_ack || null, last_name: s.ack_name || s.last_name || null, bytes: s.last_bytes || null, gz: s.last_gz || null, files: s.ack_files ?? null, missing: s.ack_missing ?? null, folder: s.ack_folder || null, hours, late: (pullHours != null && pullHours > 26) || (hours != null && hours > 50), local_files: fileList().length, nightly_at: n.at, nightly_name: n.name, nightly_hours: nightlyHours, fresh_hours: fresh ? fresh.h : null, fresh_src: fresh ? fresh.src : null };
}

function keepDays() { try { var v = +require('./db').getSettings().backup_keep_days; return v > 0 ? Math.round(v) : 30; } catch (e) { return 30; } }   // 2026-12-07: مدة الاحتفاظ بنسخ قاعدة البيانات (افتراضي 30 يوم)
function script(base, key) { return SCRIPT.replace('__BASE__', base).replace('__KEY__', key).replace('__KEEP__', String(keepDays())); }
async function route({ req, res, p, method, u, send, forbid, url }) {
  if (!['backup-key', 'backup-script', 'backup-status'].includes(p[0])) return false;
  if (u.role !== 'admin') throw forbid('النسخ الاحتياطي لمدير النظام فقط');
  if (p[0] === 'backup-status' && method === 'GET') return send(res, 200, status()), true;
  if (p[0] === 'backup-key') { if (method === 'POST') { const k = rotateKey(); D.audit(u.username, 'backup_key_rotate', 'settings', ''); return send(res, 200, { key: k }), true; } if (method === 'GET') return send(res, 200, { key: getKey(true) }), true; }
  if (p[0] === 'backup-script' && method === 'GET') { const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim(); const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim(); const base = /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `${/^(localhost|127\.)/.test(host) ? 'http' : proto}://${host}` : 'https://dashboard.diziel.app'; D.audit(u.username, 'backup_script', 'settings', ''); return send(res, 200, { script: script(base, getKey(true)), base }), true; }
  return false;
}

// السكريبت الذي يُلصق في script.google.com على حساب جوجل الخاص بالشركة (فيه رابط النظام والمفتاح جاهزان)
const SCRIPT = `/**
 * نسخة احتياطية يومية من نظام ديزل على جوجل درايف.
 * التشغيل: الصق الكود ده في مشروع جديد على script.google.com، واختار الدالة setup واضغط Run مرة واحدة ووافق على الصلاحيات.
 * بعدها كل يوم الساعة 3 الفجر النسخة بتتحفظ لوحدها في فولدر "نسخ احتياطية - ديزل" على درايف.
 * المفتاح اللي تحت سري: أي حد معاه المفتاح يقدر ينزّل نسخة من كل بيانات الشركة. لو اتسرّب، جدّده من إعدادات النظام والصق السكريبت الجديد.
 */
var BASE_URL = '__BASE__';
var KEY = '__KEY__';
var FOLDER_NAME = 'نسخ احتياطية - ديزل';
// سياسة الاحتفاظ (قرار محمد 2026-12-07): بنحتفظ بـ 30 نسخة يومية من قاعدة البيانات، والأقدم بيتنقل لسلة المهملات.
// القيمة بتتحكم من إعداد النظام backup_keep_days (الافتراضي 30)، وبتتطبع هنا وقت توليد السكريبت.
var KEEP_DAYS = __KEEP__;
var MAX_FILES_PER_RUN = 60; // أقصى عدد مرفقات جديدة في المرة الواحدة

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('backupNow').timeBased().everyDays(1).atHour(3).create();
  backupNow();
}
function stopBackup() { ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); }); }
function folder_(parent, name) { var it = (parent || DriveApp).getFoldersByName(name); return it.hasNext() ? it.next() : (parent || DriveApp).createFolder(name); }
function get_(path) {
  var r = UrlFetchApp.fetch(BASE_URL + path, { headers: { 'X-Backup-Key': KEY }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('فشل السحب من النظام (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 200));
  return r;
}
function backupNow() {
  var started = Date.now(); var root = folder_(null, FOLDER_NAME); var dbDir = folder_(root, 'قاعدة البيانات'); var fDir = folder_(root, 'المرفقات');
  // 1) قاعدة البيانات
  var r = get_('/api/backup-export'); var h = r.getHeaders(); var name = h['X-Backup-Name'] || h['x-backup-name'] || ('diziel-' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '') + '.db.gz.enc');
  dbDir.createFile(r.getBlob().setName(name));
  // 2) المرفقات الجديدة فقط
  var have = {}; var it = fDir.getFiles(); while (it.hasNext()) { have[it.next().getName()] = true; }
  var list = JSON.parse(get_('/api/backup-export/files').getContentText()).files || []; var added = 0, missing = 0;
  for (var i = 0; i < list.length; i++) {
    if (have[list[i].name]) continue;
    if (added >= MAX_FILES_PER_RUN || Date.now() - started > 4 * 60 * 1000) { missing++; continue; }
    fDir.createFile(get_('/api/backup-export/file/' + encodeURIComponent(list[i].name)).getBlob().setName(list[i].name)); added++;
  }
  // 3) النسخ القديمة
  var all = []; it = dbDir.getFiles(); while (it.hasNext()) { var f = it.next(); if (/^diziel-.*\\.db\\.gz(\\.enc)?$/.test(f.getName())) all.push(f); }
  all.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  for (var j = KEEP_DAYS; j < all.length; j++) all[j].setTrashed(true);
  // 4) تأكيد للنظام
  UrlFetchApp.fetch(BASE_URL + '/api/backup-export/ack', { method: 'post', contentType: 'application/json', headers: { 'X-Backup-Key': KEY, 'X-Requested-With': 'app' }, payload: JSON.stringify({ saved: name, files: list.length - missing, missing: missing, folder: FOLDER_NAME }), muteHttpExceptions: true });
}
`;
module.exports = { publicRoute, route, status, getKey, rotateKey, snapshot, fileList, script };
