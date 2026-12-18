'use strict';
// ZIP مشفر بـ AES-256 (WinZip AE-2): يفتح بـ 7-Zip أو WinRAR أو Keka أو The Unarchiver بكلمة السر. ملف واحد جواه قاعدة البيانات مضغوطة.
// المشتقات: PBKDF2-HMAC-SHA1 (1000 دورة حسب مواصفة WinZip)، AES-256-CTR (عداد little-endian)، توثيق HMAC-SHA1 (10 بايت). قوة الحماية = قوة كلمة السر.
const crypto = require('node:crypto'), zlib = require('node:zlib');
function ctr(key, data) {   // AES-CTR بعداد 128-بت little-endian يبدأ من 1 (زي WinZip)
  const out = Buffer.allocUnsafe(data.length), ecb = (b) => { const c = crypto.createCipheriv('aes-256-ecb', key, null); c.setAutoPadding(false); return c.update(b); }; let blk = 1n; const CH = 4096;
  for (let off = 0; off < data.length; off += CH * 16) { const n = Math.min(CH, Math.ceil((data.length - off) / 16)), ctrs = Buffer.allocUnsafe(n * 16); for (let i = 0; i < n; i++, blk++) { ctrs.writeBigUInt64LE(blk, i * 16); ctrs.writeBigUInt64LE(0n, i * 16 + 8); } const ks = ecb(ctrs), end = Math.min(off + n * 16, data.length); for (let j = off; j < end; j++) out[j] = data[j] ^ ks[j - off]; }
  return out;
}
const derive = (pw, salt) => { const k = crypto.pbkdf2Sync(Buffer.from(String(pw), 'utf8'), salt, 1000, 66, 'sha1'); return { enc: k.subarray(0, 32), auth: k.subarray(32, 64), pv: k.subarray(64, 66) }; };
const EXTRA = Buffer.from([0x01, 0x99, 0x07, 0x00, 0x02, 0x00, 0x41, 0x45, 0x03, 0x08, 0x00]);   // 0x9901: AE-2, "AE", AES-256, الطريقة الأصلية deflate
function dosTime(d) { return [((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff, (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff]; }
function encryptZip(name, raw, pw, when) {
  const nm = Buffer.from(name, 'utf8'), salt = crypto.randomBytes(16), k = derive(pw, salt), def = zlib.deflateRawSync(raw, { level: 6 }), ct = ctr(k.enc, def), mac = crypto.createHmac('sha1', k.auth).update(ct).digest().subarray(0, 10);
  const body = Buffer.concat([salt, k.pv, ct, mac]), [t, dt] = dosTime(when || new Date());
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(51, 4); lh.writeUInt16LE(0x0801, 6); lh.writeUInt16LE(99, 8); lh.writeUInt16LE(t, 10); lh.writeUInt16LE(dt, 12); lh.writeUInt32LE(0, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26); lh.writeUInt16LE(EXTRA.length, 28);   // 0x0800 = أسماء UTF-8
  const local = Buffer.concat([lh, nm, EXTRA, body]);
  const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(0x0333, 4); ch.writeUInt16LE(51, 6); ch.writeUInt16LE(0x0801, 8); ch.writeUInt16LE(99, 10); ch.writeUInt16LE(t, 12); ch.writeUInt16LE(dt, 14); ch.writeUInt32LE(0, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt16LE(EXTRA.length, 30); ch.writeUInt32LE(0x81800000, 38); ch.writeUInt32LE(0, 42);
  const cd = Buffer.concat([ch, nm, EXTRA]), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, cd, end]);
}
function decryptZip(buf, pw) {   // يفك ملف الـZIP الذي أنشأناه (مدخل واحد). يرمي خطأ إن كانت كلمة السر خطأ أو تغيّر الملف
  if (buf.readUInt32LE(0) !== 0x04034b50 || buf.readUInt16LE(8) !== 99) throw new Error('الملف ليس نسخة ديزل مشفرة (ZIP AES)');
  const nl = buf.readUInt16LE(26), xl = buf.readUInt16LE(28), cs = buf.readUInt32LE(18), start = 30 + nl + xl, body = buf.subarray(start, start + cs), salt = body.subarray(0, 16), k = derive(pw, salt);
  if (!k.pv.equals(body.subarray(16, 18))) throw new Error('كلمة السر غلط'); const ct = body.subarray(18, body.length - 10), mac = crypto.createHmac('sha1', k.auth).update(ct).digest().subarray(0, 10);
  if (!crypto.timingSafeEqual(mac, body.subarray(body.length - 10))) throw new Error('الملف اتغيّر أو ناقص (فشل التوثيق)'); return zlib.inflateRawSync(ctr(k.enc, ct));
}
module.exports = { encryptZip, decryptZip };
