'use strict';
// التحقق بخطوتين بتطبيق أكواد (TOTP - RFC 6238): 6 أرقام كل 30 ثانية، متوافق مع Google Authenticator وMicrosoft Authenticator.
const crypto = require('node:crypto');
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function b32encode(buf) { let bits = 0, val = 0, out = ''; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += ALPHA[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += ALPHA[(val << (5 - bits)) & 31]; return out; }
function b32decode(str) { let bits = 0, val = 0; const out = []; for (const ch of String(str).toUpperCase().replace(/[^A-Z2-7]/g, '')) { val = (val << 5) | ALPHA.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
function hotp(secret, counter) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(msg).digest(); const o = h[h.length - 1] & 15;
  return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1000000).padStart(6, '0');
}
const stepNow = (t = Date.now()) => Math.floor(t / 30000);
const newSecret = () => b32encode(crypto.randomBytes(20));
// يرجع رقم الخطوة الزمنية المطابقة أو null. يقبل الخطوة السابقة والتالية لفرق التوقيت، ويرفض إعادة استخدام نفس الكود (lastStep).
function verify(secret, code, lastStep, t = Date.now()) {
  const c = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(c) || !secret) return null;
  const now = stepNow(t);
  for (const s of [now, now - 1, now + 1]) { if (lastStep != null && s <= lastStep) continue; const exp = hotp(secret, s); if (crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(c))) return s; }
  return null;
}
const uri = (secret, account, issuer) => `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
const hashCode = (c) => crypto.createHash('sha256').update(String(c).replace(/[\s-]/g, '').toUpperCase()).digest('hex');
function newRecovery() { const codes = Array.from({ length: 10 }, () => { const r = crypto.randomBytes(5).toString('hex').toUpperCase(); return r.slice(0, 5) + '-' + r.slice(5); }); return { codes, hashes: codes.map(hashCode) }; }
module.exports = { newSecret, verify, hotp, stepNow, uri, newRecovery, hashCode, b32encode, b32decode };
