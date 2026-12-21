'use strict';
// بند 432 (2026-12-17، قرار محمد): كلمة سر مستقلة تمامًا لتشفير ZIP صفحة الهبوط (landing.js) —
// منفصلة عن مفتاح النسخة الليلية (اللي بقى زوج عام/خاص مش قابل للقراءة التلقائية من السيرفر بعد بند 432).
// نفس نمط التخزين القديم لنسخة.js: كلمة سر بتتسجل مرة واحدة يدويًا، مشفرة على السيرفر بمفتاح سيرفر منفصل خاص بيها هي بس.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const D = require('./db');
const _KV = require('./keyvault'), _KEYR = _KV.resolveRead(D.DATA_DIR, 'landing.key', path.join('keys', 'landing.key'));
const KEYF = _KEYR.path;
D.db.exec('CREATE TABLE IF NOT EXISTS landing_pw (id INTEGER PRIMARY KEY CHECK (id=1), pw_enc TEXT, set_by TEXT, set_at TEXT)');

function key() {
  try { const k = fs.readFileSync(KEYF); if (k.length === 32) return k; } catch {}
  fs.mkdirSync(path.dirname(KEYF), { recursive: true, mode: 0o700 }); const nk = crypto.randomBytes(32); fs.writeFileSync(KEYF, nk, { mode: 0o600, flag: 'wx' }); return fs.readFileSync(KEYF);
}
const seal = (pw) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv), ct = Buffer.concat([c.update(String(pw), 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64'); };
const unseal = (s) => { const b = Buffer.from(String(s), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };
const sealChecked = (pw) => { const enc = seal(pw); let back = null; try { back = unseal(enc); } catch (e) { back = null; } if (back !== pw) { const e = new Error('حفظ كلمة سر صفحة الهبوط مرفوض: القفل والفك غير متطابقين — لم تُخزَّن كلمة السر.'); e.code = 'LD_SEAL_MISMATCH'; throw e; } return enc; };

function setPassword(user, pw, pw2, bad) {
  if (!pw || pw.length < 16) throw bad('كلمة سر صفحة الهبوط لازم 16 حرف على الأقل');
  if (pw !== pw2) throw bad('كلمتا السر غير متطابقتين');
  const enc = sealChecked(pw), t = new Date().toISOString();
  D.db.prepare('INSERT INTO landing_pw(id,pw_enc,set_by,set_at) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET pw_enc=excluded.pw_enc, set_by=excluded.set_by, set_at=excluded.set_at').run(enc, user, t);
  D.audit(user, 'landing_password_set', 'settings', 'landing', { decision: '432 (عبر main) — مستقلة عن مفتاح النسخة الليلية' });
  return { ok: true, has_password: true, set_by: user, set_at: t };
}
function password() { const r = D.db.prepare('SELECT pw_enc FROM landing_pw WHERE id=1').get(); try { return r && r.pw_enc ? unseal(r.pw_enc) : null; } catch { return null; } }
function info() { const r = D.db.prepare('SELECT pw_enc, set_by, set_at FROM landing_pw WHERE id=1').get(); return { has_password: !!(r && r.pw_enc), set_by: r ? r.set_by : null, set_at: r ? r.set_at : null }; }

module.exports = { setPassword, password, info };
