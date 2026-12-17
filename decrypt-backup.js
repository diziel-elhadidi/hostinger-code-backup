'use strict';
// فك تشفير نسخة ديزل: node decrypt-backup.js <in.db.gz.enc> <out.db.gz> [ملف المفتاح]
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const [inF, outF, keyF] = process.argv.slice(2);
if (!inF || !outF) { console.error('الاستخدام: node decrypt-backup.js <in.db.gz.enc> <out.db.gz> [keyfile]'); process.exit(1); }
const kp = keyF || path.join(process.env.DATA_DIR || path.join(process.env.HOME || '.', 'ops-data'), 'backup-enc.key');
const key = Buffer.from(fs.readFileSync(kp, 'utf8').trim(), 'base64');
if (key.length !== 32) { console.error('المفتاح ليس ٣٢ بايت'); process.exit(1); }
const buf = fs.readFileSync(inF);
if (buf.slice(0, 6).toString() !== 'DZENC1') { console.error('ليس ملفًا مشفَّرًا من ديزل'); process.exit(1); }
const iv = buf.slice(6, 18), tag = buf.slice(18, 34), body = buf.slice(34);
const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
let out; try { out = Buffer.concat([d.update(body), d.final()]); } catch (e) { console.error('فك التشفير فشل: ' + e.message); process.exit(2); }
fs.writeFileSync(outF, out, { mode: 0o600 });
console.log('اتفك: ' + outF + ' (' + out.length + ' بايت)');
