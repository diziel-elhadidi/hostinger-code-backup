'use strict';
// بند 124 (2026-12-17، قرار محمد عبر main): نسخة مشفرة من داخل النظام.
// القواعد: كلمة السر بتتطلب لحظة الإنشاء ومبتتخزنش في أي مكان (مفيش سر على السيرفر)،
// الصيغة .dzbk (scrypt + AES-256-GCM من bkcrypto) — أقوى من ZIP-AES، والملف بيتحفظ 600 في مجلد محمي.
// كل إنشاء وكل تنزيل بيتسجل في audit، والتذكير الأسبوعي بيتحسب من آخر تنزيل (backupx.status).
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const BK = require('./bkcrypto');

const MIN_PW = 12;
const MAGIC = Buffer.from('DZBK1');

function dirOf(D) { return path.join(D.DATA_DIR, 'owner-backups'); }

function create(D, opts) {
  const o = opts || {};
  const pw = String(o.passphrase == null ? '' : o.passphrase);
  if (!pw) return { ok: false, error: 'النسخة من غير كلمة سر ممنوعة. اكتب كلمة سر قوية (12 حرف على الأقل).' };
  if (pw.length < MIN_PW) return { ok: false, error: 'كلمة سر النسخة يجب أن تكون {} حرف على الأقل.'.replace('{}', String(MIN_PW)) };   // ١ يناير ٢٠٢٧: قالب واحد بمكان متغيّر بدل اللزق (تحويل الفصحى — instinct/msa-0101)
  const BX = o.backupx || require('./backupx');
  let raw;
  try { raw = BX.scrubbed(); } catch (e) { return { ok: false, error: 'تعذر تجهيز لقطة القاعدة: ' + String(e.message).slice(0, 80) }; }
  const gz = zlib.gzipSync(raw, { level: 9 });
  const enc = BK.encrypt(gz, pw);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const name = 'Diziel-owner-' + stamp + '.dzbk';
  const dir = dirOf(D);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const full = path.join(dir, name);
  fs.writeFileSync(full, enc, { mode: 0o600 });
  try { fs.chmodSync(full, 0o600); } catch (e) {}
  const sha = crypto.createHash('sha256').update(enc).digest('hex');
  try { D.audit(o.user || 'النظام', 'owner_backup_created', 'backup', name, { bytes: enc.length, sha256: sha.slice(0, 16), tables: 'scrubbed' }); } catch (e) {}
  return { ok: true, name, path: full, bytes: enc.length, sha256: sha };
}

function verify(D, name, passphrase) {
  const full = path.join(dirOf(D), path.basename(String(name || '')));
  let buf;
  try { buf = fs.readFileSync(full); } catch (e) { return { ok: false, error: 'الملف مش موجود.' }; }
  if (!buf.subarray(0, 5).equals(MAGIC)) return { ok: false, error: 'الملف مش نسخة ديزل (.dzbk).' };
  let raw;
  try { raw = zlib.gunzipSync(BK.decrypt(buf, String(passphrase || ''))); } catch (e) { return { ok: false, error: 'تعذر فتح النسخة: كلمة السر غلط أو الملف تالف.' }; }
  const head = raw.subarray(0, 16).toString('latin1');
  const sqliteOk = head.startsWith('SQLite format 3');
  return { ok: sqliteOk, bytes: raw.length, sqlite: sqliteOk, error: sqliteOk ? null : 'المحتوى مش قاعدة SQLite.' };
}

function markDownloaded(D, name, user) {
  try { D.audit(user || 'النظام', 'owner_backup_downloaded', 'backup', String(name), {}); } catch (e) {}
  return true;
}

// تذكير جوه مركز الإشعارات بس (main 2026-12-17): مفيش رسالة لمحمد في الشات بسبب النسخ،
// ومفيش تذكير قبل 30 يوم من آخر تنزيل ناجح.
const REMIND_DAYS = 30;
function reminder(D, t) {
  const BX = require('./backupx');
  let st = {};
  try { st = BX.status() || {}; } catch (e) { st = {}; }
  const days = st.download_age_days;
  const ts = t || Date.now();
  const due = (days == null) || (days >= REMIND_DAYS);
  return { due, download_age_days: days == null ? null : days, threshold_days: REMIND_DAYS, channel: 'inapp', at: ts };
}

module.exports = { create, verify, markDownloaded, reminder, dirOf, MIN_PW, MAGIC, REMIND_DAYS };
