'use strict';
const crypto = require('node:crypto'); const MAGIC = Buffer.from('DZBK1');
function encrypt(raw, pw) { const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = crypto.scryptSync(pw, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }); const c = crypto.createCipheriv('aes-256-gcm', key, iv); const ct = Buffer.concat([c.update(raw), c.final()]); return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), ct]); }
function decrypt(buf, pw) { if (!buf.subarray(0, 5).equals(MAGIC)) throw new Error('الملف ليس نسخة ديزل'); const salt = buf.subarray(5, 21), iv = buf.subarray(21, 33), tag = buf.subarray(33, 49), key = crypto.scryptSync(pw, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }); const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag); return Buffer.concat([d.update(buf.subarray(49)), d.final()]); }

// بند 432: صيغة تانية (DZBK2) لما يكون عندنا مفتاح ملف عشوائي 32 بايت جاهز (مش كلمة سر بني آدم) —
// بتتلف معاها كلمة سر الـscrypt المكلفة والغير لازمة هنا، والمفتاح العشوائي هو نفسه اللي بيتغلّف
// بالمفتاح العام (bkkeypair.js) ويتسجل جوه نفس الملف. الشكل:
//   MAGIC2(5) | kidLen(1) | kid(kidLen) | wrappedLen(2,BE) | wrapped(wrappedLen) | iv(12) | tag(16) | ct(...)
const MAGIC2 = Buffer.from('DZBK2');
function encryptKey(raw, key32, kid, wrapped) {
  if (!Buffer.isBuffer(key32) || key32.length !== 32) throw new Error('bkcrypto.encryptKey: محتاج مفتاح 32 بايت');
  const kidBuf = Buffer.from(String(kid), 'utf8'); if (kidBuf.length > 255) throw new Error('bkcrypto.encryptKey: kid طويل جدًا');
  if (!Buffer.isBuffer(wrapped) || wrapped.length > 65535) throw new Error('bkcrypto.encryptKey: wrapped غير صالح');
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key32, iv), ct = Buffer.concat([c.update(raw), c.final()]);
  const head = Buffer.alloc(1 + kidBuf.length + 2); head[0] = kidBuf.length; kidBuf.copy(head, 1); head.writeUInt16BE(wrapped.length, 1 + kidBuf.length);
  return Buffer.concat([MAGIC2, head, wrapped, iv, c.getAuthTag(), ct]);
}
// بيرجع {kid, wrapped} عشان المستدعي (nightly.js) يفك المفتاح المغلّف بالخاص لو كان عنده، أو يبلّغ إنه محتاج الخاص.
// مفيش فك فعلي هنا — السيرفر ما يحتفظش بالخاص خالص (بند 432).
function peekKey2(buf) {
  if (!buf.subarray(0, 5).equals(MAGIC2)) return null;
  let p = 5; const kidLen = buf[p]; p += 1; const kid = buf.subarray(p, p + kidLen).toString('utf8'); p += kidLen;
  const wrappedLen = buf.readUInt16BE(p); p += 2; const wrapped = buf.subarray(p, p + wrappedLen); p += wrappedLen;
  const iv = buf.subarray(p, p + 12); p += 12; const tag = buf.subarray(p, p + 16); p += 16; const ct = buf.subarray(p);
  return { kid, wrapped, iv, tag, ct };
}
// فك فعلي — بيحتاج المفتاح الخاص PEM من بره (المالك)، مش من السيرفر. مبني عشان لو حد محتاج أداة استرجاع offline يستخدمه، مش بيتنادى من أي راوت على السيرفر.
function decryptKey2WithPrivate(buf, privatePem) {
  const parts = peekKey2(buf); if (!parts) throw new Error('الملف ليس DZBK2');
  const fileKey = crypto.privateDecrypt({ key: privatePem, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, parts.wrapped);
  const d = crypto.createDecipheriv('aes-256-gcm', fileKey, parts.iv); d.setAuthTag(parts.tag);
  return Buffer.concat([d.update(parts.ct), d.final()]);
}
module.exports = { encrypt, decrypt, MAGIC, encryptKey, peekKey2, decryptKey2WithPrivate, MAGIC2 };
