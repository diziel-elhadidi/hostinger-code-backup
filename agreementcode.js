'use strict';
// 475 — كود الموافقة على الاتفاق: بيتولد لحظة ما العرض يوصل «تم الاتفاق» بس، ومربوط برقم العرض
// وسعره النهائي. إيميل بس دلوقتي (SMS/واتساب بند منفصل بعد الإطلاق). صالح 10 دقايق، استخدام
// مرة واحدة، 5 محاولات. النجاح بيتسجل في سجل التأكيدات بس (مين ومتى وإيه الـIP) — من غير ما
// يقفل أو يمنع أي حاجة تانية (منع بدء الرحلة نفسه بند 168 منفصل).
const crypto = require('crypto'); const D = require('./db');
// 2026-12-21: كان اسمه agreement_codes — نفس اسم جدول agreement.js (ref/user_id) فكان واحد منهم بيكسب
// والثاني كل استعلاماته تفشل. بقى جدول مستقل بكوده.
D.db.exec('CREATE TABLE IF NOT EXISTS agreement_offer_codes (offer TEXT PRIMARY KEY, hash TEXT NOT NULL, salt TEXT NOT NULL, price REAL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL)');
D.db.exec('CREATE TABLE IF NOT EXISTS agreement_confirmations (offer TEXT PRIMARY KEY, confirmed_at INTEGER NOT NULL, by_user TEXT, ip TEXT)');
const TTL = 10 * 60 * 1000, MAX_TRIES = 5;
const hashOf = (offer, code, salt, price) => crypto.createHash('sha256').update(`${salt}|${offer}|${code}|${price == null ? '' : price}`).digest('hex');

// بيتولد ويتخزن هاشه بس (مفيش كود نص صافي مخزّن) — القيمة الراجعة هي اللي بتتبعت بالإيميل
function issue(offer, price) {
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  D.db.prepare('INSERT OR REPLACE INTO agreement_offer_codes(offer,hash,salt,price,expires,attempts,sent_at) VALUES(?,?,?,?,?,0,?)')
    .run(offer, hashOf(offer, code, salt, price), salt, price == null ? null : +price, Date.now() + TTL, Date.now());
  return { code, expires_in_min: TTL / 60000 };
}

// بيرجع true/false. لو السعر اتغيّر بعد ما اتبعت الكود، الكود القديم بيفشل (مربوط بالسعر وقت الإصدار)
function verify(offer, code, price, who, ip) {
  const row = D.db.prepare('SELECT * FROM agreement_offer_codes WHERE offer=?').get(offer);
  const c = String(code || '').replace(/\D/g, '');
  if (!row || Date.now() > row.expires || row.attempts >= MAX_TRIES) return false;
  const priceMatches = row.price == null ? price == null : Number(row.price) === Number(price);
  if (!priceMatches) return false;
  const a = Buffer.from(hashOf(offer, c, row.salt, row.price)), b = Buffer.from(row.hash);
  if (c.length === 6 && a.length === b.length && crypto.timingSafeEqual(a, b)) {
    D.db.prepare('DELETE FROM agreement_offer_codes WHERE offer=?').run(offer);
    D.db.prepare('INSERT OR REPLACE INTO agreement_confirmations(offer,confirmed_at,by_user,ip) VALUES(?,?,?,?)').run(offer, Date.now(), who || null, ip || null);
    return true;
  }
  D.db.prepare('UPDATE agreement_offer_codes SET attempts=attempts+1 WHERE offer=?').run(offer);
  return false;
}

const pending = (offer) => { const r = D.db.prepare('SELECT expires,attempts FROM agreement_offer_codes WHERE offer=?').get(offer); return r && Date.now() <= r.expires && r.attempts < MAX_TRIES; };
const confirmationOf = (offer) => D.db.prepare('SELECT * FROM agreement_confirmations WHERE offer=?').get(offer) || null;

module.exports = { issue, verify, pending, confirmationOf, TTL, MAX_TRIES };
