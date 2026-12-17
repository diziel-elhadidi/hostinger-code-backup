'use strict';
// decrypt-backup.js — استرجاع نسخة ديزل. بيقرا كل الصيغ:
//   dzbk (DZBK1)  = scrypt (N=2^15) + AES-256-GCM  ← الافتراضي الحالي (بند 344)
//   dzbk v2 (DZBK2) = PBKDF2-SHA256 + AES-256-GCM  (نسخ ما قبل 344)
//   zip (WinZip AE-2) = PBKDF2-HMAC-SHA1 1000 دورة ← قديمة/تصدير، بتحذير
//   db.gz.enc (DZENC1) = الصيغة القديمة بمفتاح سيرفر
// الاستخدام: node decrypt-backup.js <in> <out> [password]
//   أو كلمة السر من متغير البيئة DZ_BK_PW (عشان ما تتحطش في history).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const [inF, outF, pwArg] = process.argv.slice(2);
if (!inF || !outF) {
  console.error('الاستخدام: node decrypt-backup.js <in.dzbk|in.zip|in.db.gz.enc> <out.db> [password]');
  process.exit(1);
}
const pw = pwArg || process.env.DZ_BK_PW || '';
const buf = fs.readFileSync(inF);
let out = null, fmt = '';

function finish(tag, warning) {
  fs.writeFileSync(outF, out, { mode: 0o600 });
  console.log('اتفك: ' + outF + ' (' + out.length + ' بايت) · الصيغة: ' + tag);
  if (warning) console.log('تحذير: ' + warning);
}

try {
  if (buf.subarray(0, 5).toString() === 'DZBK1') {
    if (!pw) { console.error('الصيغة dzbk تحتاج كلمة السر: مرّرها كوسيط أو DZ_BK_PW'); process.exit(1); }
    fmt = 'dzbk (scrypt + AES-256-GCM)';
    out = require('./bkcrypto').decrypt(buf, pw);
    finish(fmt);
  } else if (buf.subarray(0, 6).toString() === 'DZENC1') {
    fmt = 'db.gz.enc (legacy, مفتاح سيرفر)';
    const kp = process.env.DZ_KEY_FILE || path.join(process.env.DATA_DIR || path.join(process.env.HOME || '.', 'ops-data'), 'backup-enc.key');
    const key = Buffer.from(fs.readFileSync(kp, 'utf8').trim(), 'base64');
    if (key.length !== 32) { console.error('المفتاح ليس ٣٢ بايت'); process.exit(1); }
    const iv = buf.subarray(6, 18), tag = buf.subarray(18, 34), body = buf.subarray(34);
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
    out = Buffer.concat([d.update(body), d.final()]);
    finish(fmt);
  } else {
    const ZIP = require('./zipaes');
    if (!pw) { console.error('النسخة تحتاج كلمة السر: مرّرها كوسيط أو DZ_BK_PW'); process.exit(1); }
    if (typeof ZIP.isDzbk === 'function' && typeof ZIP.decryptDzbk === 'function' && ZIP.isDzbk(buf)) { fmt = 'dzbk v2 (PBKDF2-SHA256)'; out = ZIP.decryptDzbk(buf, pw); finish(fmt); }
    else if (buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50) {
      fmt = 'zip (WinZip AE-2)';
      out = ZIP.decryptZip(buf, pw);
      finish(fmt, 'صيغة zip تستخدم PBKDF2 بـ1000 دورة — أضعف من dzbk. حوّل النسخ القديمة لـdzbk عند أول فرصة.');
    } else { console.error('صيغة غير معروفة: ' + inF); process.exit(1); }
  }
} catch (e) {
  console.error('فك التشفير فشل: ' + String((e && e.message) || e));
  process.exit(2);
}
