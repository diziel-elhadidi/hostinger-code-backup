'use strict';
// بند 443: كود إيميل 6 أرقام قبل إنشاء نسخة احتياطية وقبل تنزيلها.
// 10 دقايق · مربوط بالغرض (backup_create / backup_download) · مُهشَّر · بيُحرق بعد الاستخدام · 3 غلط = إلغاء.
const crypto = require('crypto');
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS backup_otp(
  user_id INTEGER NOT NULL, purpose TEXT NOT NULL, hash TEXT NOT NULL, csalt TEXT NOT NULL,
  expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, purpose))`);

// 2026-12-18 (أمر main): إرجاع الكود في الرد للاختبار الآلي بس، ومربوط بفلاج صريح.
// على برود الفلاج = رفض إقلاع، مش تحذير.
const TEST_MODE = process.env.DZ_TEST_MODE === '1';
const CI_CODE = /^\/home\/runner\/work\//.test(String(__dirname || ''));
const _ciRoots = [process.env.RUNNER_TEMP, process.env.GITHUB_WORKSPACE].filter(Boolean);
const CI_DATA = _ciRoots.length > 0 && (!process.env.DATA_DIR || _ciRoots.some((r) => String(process.env.DATA_DIR).startsWith(String(r))));
// 2026-12-18 (أمر main): استثناء الـCI بس — كود تحت /home/runner/work + بيانات جوه RUNNER_TEMP (نفس شرطي envguard.js).
if (TEST_MODE && !/test\.diziel\.app/.test(__dirname) && !(CI_CODE && CI_DATA)) {
  try { console.log('BACKUP_OTP TEST_MODE: code=' + __dirname + ' data=' + String(process.env.DATA_DIR || '') + ' ci=' + (CI_CODE && CI_DATA)); } catch (e) {}
  throw new Error('DZ_TEST_MODE=1 ممنوع على برود — الكود بيرجع في الرد وده تسريب لنسخة القاعدة. اطفي الفلاج.');
}
const TTL = 10 * 60 * 1000, MAX_TRIES = 3, COOLDOWN = 30 * 1000;
const PURPOSES = { backup_create: 'إنشاء نسخة', backup_download: 'تنزيل نسخة' };
const hashOf = (u, purpose, code, salt) =>
  crypto.createHash('sha256').update(`${salt}|${u.id}|${purpose}|${u.salt || ''}|${code}`).digest('hex');
const mask = (e) => { const [a, b] = String(e || '').split('@'); return b ? (a.length <= 2 ? a[0] : a.slice(0, 2)) + '***@' + b : ''; };

function emailOf(u) {
  try { const r = D.db.prepare('SELECT email FROM users WHERE id=?').get(u.id); return String((r && r.email) || '').trim(); } catch (e) { return ''; }
}

async function issue(u, purpose) {
  if (!PURPOSES[purpose]) { const e = new Error('غرض غير معروف'); e.status = 400; throw e; }
  const email = emailOf(u);
  if (!email) {
    D.audit(u.username, 'backup_otp_no_email', 'users', String(u.id), { purpose });
    const e = new Error('الحساب مفيهوش إيميل — النسخة من داخل النظام متاحة للإدارة بإيميل موثّق فقط');
    e.status = 403; e.code = 'NO_EMAIL'; throw e;
  }
  const row = D.db.prepare('SELECT sent_at FROM backup_otp WHERE user_id=? AND purpose=?').get(u.id, purpose);
  if (row && Date.now() - row.sent_at < COOLDOWN) { const e = new Error('استنى شوية قبل ما تطلب كود تاني'); e.status = 429; throw e; }
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  D.db.prepare('INSERT OR REPLACE INTO backup_otp(user_id,purpose,hash,csalt,expires,attempts,sent_at) VALUES(?,?,?,?,?,0,?)')
    .run(u.id, purpose, hashOf(u, purpose, code, salt), salt, Date.now() + TTL, Date.now());
  D.audit(u.username, 'backup_otp_sent', 'users', String(u.id), { purpose, to: mask(email) });
  // الكود بيتبعت بالإيميل الفعلي دايمًا
  try { await require('./emailauth').deliver(Object.assign({}, u, { email }), code, 'كود نسخة احتياطية — ديزل'); }
  catch (e) { D.audit(u.username, 'backup_otp_mailfail', 'users', String(u.id), { purpose, err: String(e.message || e).slice(0, 120) }); }
  const out = { ok: true, purpose, to: mask(email), ttl_seconds: Math.floor(TTL / 1000) };
  if (TEST_MODE) out.code = code;   // اختبار آلي بس — مش بينفع على برود (فحص الإقلاع فوق)
    // بند 443 (دمج من نسختي): إشعار فوري لكل حسابات المالك لحظة الطلب — مش لحظة التنفيذ، عشان لو الطلب مش من المالك يتحرك فورًا
  try {
    const owners = require('./backupx').ownerNames().map((x) => String(x).toLowerCase()).filter(Boolean);
    if (owners.length) {
      const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND LOWER(username) IN (" + owners.map(() => '?').join(',') + ")").all(...owners).map((r) => r.id);
      if (ids.length) require('./notify').notify(ids, { title: 'طلب كود تأكيد عملية نسخ احتياطي', body: (u.name || u.username) + ' (' + u.username + ') طلب كود تأكيد لعملية «' + (PURPOSES[purpose] && (PURPOSES[purpose].ar || PURPOSES[purpose])) + '» على النسخ الاحتياطي.', url: '/staff/#/backup', tag: 'backupotp-' + u.username + '-' + purpose + '-' + Date.now() , type: 'settings'});
    }
  } catch (e) { console.error('backupotp notify', e && e.message); }
return out;
}

function verify(u, purpose, code) {
  if (!PURPOSES[purpose]) { const e = new Error('غرض غير معروف'); e.status = 400; throw e; }
  const row = D.db.prepare('SELECT * FROM backup_otp WHERE user_id=? AND purpose=?').get(u.id, purpose);
  const c = String(code || '').replace(/\D/g, '');
  const fail = (msg, extra) => {
    D.audit(u.username, 'backup_otp_fail', 'users', String(u.id), Object.assign({ purpose }, extra || {}));
    const e = new Error(msg); e.status = 403; e.code = 'OTP_FAIL'; throw e;
  };
  if (!row) fail('اطلب كود جديد');
  if (Date.now() > row.expires) { D.db.prepare('DELETE FROM backup_otp WHERE user_id=? AND purpose=?').run(u.id, purpose); fail('الكود انتهت صلاحيته — اطلب كود جديد', { reason: 'expired' }); }
  if (row.attempts >= MAX_TRIES) { D.db.prepare('DELETE FROM backup_otp WHERE user_id=? AND purpose=?').run(u.id, purpose); fail('الكود اتلغى بعد 3 محاولات — اطلب كود جديد', { reason: 'locked' }); }
  const a = Buffer.from(hashOf(u, purpose, c, row.csalt)), b = Buffer.from(row.hash);
  const okc = c.length === 6 && a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!okc) {
    const n = row.attempts + 1;
    if (n >= MAX_TRIES) { D.db.prepare('DELETE FROM backup_otp WHERE user_id=? AND purpose=?').run(u.id, purpose); fail('الكود اتلغى بعد 3 محاولات — اطلب كود جديد', { reason: 'locked', attempts: n }); }
    D.db.prepare('UPDATE backup_otp SET attempts=? WHERE user_id=? AND purpose=?').run(n, u.id, purpose);
    fail('كود غلط — فاضل ' + (MAX_TRIES - n) + ' محاولة', { attempts: n });
  }
  D.db.prepare('DELETE FROM backup_otp WHERE user_id=? AND purpose=?').run(u.id, purpose);   // يُحرق بعد الاستخدام
  D.audit(u.username, 'backup_otp_ok', 'users', String(u.id), { purpose });
  return true;
}

module.exports = { issue, verify, PURPOSES, TTL, MAX_TRIES, emailOf, mask };
