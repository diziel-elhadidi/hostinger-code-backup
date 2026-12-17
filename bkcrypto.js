'use strict';
const crypto = require('node:crypto'); const MAGIC = Buffer.from('DZBK1');
function encrypt(raw, pw) { const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = crypto.scryptSync(pw, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }); const c = crypto.createCipheriv('aes-256-gcm', key, iv); const ct = Buffer.concat([c.update(raw), c.final()]); return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), ct]); }
function decrypt(buf, pw) { if (!buf.subarray(0, 5).equals(MAGIC)) throw new Error('الملف ليس نسخة ديزل'); const salt = buf.subarray(5, 21), iv = buf.subarray(21, 33), tag = buf.subarray(33, 49), key = crypto.scryptSync(pw, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }); const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag); return Buffer.concat([d.update(buf.subarray(49)), d.final()]); }
module.exports = { encrypt, decrypt, MAGIC };
