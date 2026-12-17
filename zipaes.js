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
function decryptZip(buf, pw) {   // بيفك ملف الـZIP اللي عملناه (مدخل واحد). بيرمي خطأ لو كلمة السر غلط أو الملف اتغيّر
  if (buf.readUInt32LE(0) !== 0x04034b50 || buf.readUInt16LE(8) !== 99) throw new Error('الملف مش نسخة ديزل مشفرة (ZIP AES)');
  const nl = buf.readUInt16LE(26), xl = buf.readUInt16LE(28), cs = buf.readUInt32LE(18), start = 30 + nl + xl, body = buf.subarray(start, start + cs), salt = body.subarray(0, 16), k = derive(pw, salt);
  if (!k.pv.equals(body.subarray(16, 18))) throw new Error('كلمة السر غلط'); const ct = body.subarray(18, body.length - 10), mac = crypto.createHmac('sha1', k.auth).update(ct).digest().subarray(0, 10);
  if (!crypto.timingSafeEqual(mac, body.subarray(body.length - 10))) throw new Error('الملف اتغيّر أو ناقص (فشل التوثيق)'); return zlib.inflateRawSync(ctr(k.enc, ct));
}
// ===== v2 (.dzbk): AES-256-GCM + PBKDF2-HMAC-SHA256 — 2026-12-17 (قرار محمد عبر main) =====
// النسخة القديمة (WinZip AE-2 / SHA1 / 1000 دورة) بتفضل تتقري زي ما هي، والجديدة بتتكتب بصيغة أقوى.
// الصيغة: "DZBK2\0\x01" + iter(4 BE) + salt(16) + iv(12) + nameLen(2 BE) + name + ciphertext + tag(16) — كل الهيدر AAD.
const MAGIC2 = Buffer.from([0x44, 0x5a, 0x42, 0x4b, 0x32, 0x00, 0x01]);   // DZBK2\0\x01
const ITER2 = 600000;
const derive2 = (pw, salt, iter) => crypto.pbkdf2Sync(Buffer.from(String(pw), 'utf8'), salt, iter, 32, 'sha256');
const isDzbk = (buf) => buf && buf.length > 7 && buf.subarray(0, 7).equals(MAGIC2);
function encryptDzbk(name, raw, pw) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), nm = Buffer.from(String(name || 'diziel.db'), 'utf8'), it = Buffer.alloc(4);
  it.writeUInt32BE(ITER2, 0);
  const len = Buffer.alloc(2); len.writeUInt16BE(nm.length, 0);
  const head = Buffer.concat([MAGIC2, it, salt, iv, len, nm]);
  const c = crypto.createCipheriv('aes-256-gcm', derive2(pw, salt, ITER2), iv); c.setAAD(head);
  return Buffer.concat([head, c.update(raw), c.final(), c.getAuthTag()]);
}
function decryptDzbk(buf, pw) {
  if (!isDzbk(buf)) throw new Error('الملف مش نسخة dzbk (v2)');
  const iter = buf.readUInt32BE(7), salt = buf.subarray(11, 27), iv = buf.subarray(27, 39), nl = buf.readUInt16BE(39);
  if (iter < 1000 || iter > 5e6) throw new Error('عدد دورات غير مقبول في النسخة');
  const head = buf.subarray(0, 41 + nl), body = buf.subarray(41 + nl);
  if (body.length < 17) throw new Error('النسخة ناقصة');
  const tag = body.subarray(body.length - 16), ct = body.subarray(0, body.length - 16);
  const d = crypto.createDecipheriv('aes-256-gcm', derive2(pw, salt, iter), iv); d.setAAD(head); d.setAuthTag(tag);
  try { return Buffer.concat([d.update(ct), d.final()]); } catch (e) { throw new Error('كلمة السر غلط أو الملف اتغيّر'); }
}
// بيقرا أي صيغة: zip القديمة (WinZip AE-2) أو dzbk الجديدة
function decryptAny(buf, pw) {
  if (isDzbk(buf)) return decryptDzbk(buf, pw);
  if (buf && buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50) return decryptZip(buf, pw);
  throw new Error('صيغة نسخة غير معروفة');
}
module.exports = { encryptZip, decryptZip, encryptDzbk, decryptDzbk, decryptAny, isDzbk, ITER2 };
