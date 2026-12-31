'use strict';
// بند 443: عمليات النسخ الاحتياطي (استرجاع/حذف/تنزيل/تدوير مفتاح) تتأكد بكود مرسل على إيميل حساب المالك،
// صالح 10 دقايق واستخدام واحد بس، + إشعار فوري لكل حسابات المالك لحظة الطلب (مش لحظة التنفيذ، عشان لو
// الكود ده مش من المالك نفسه يتحرك فورًا). منفصل تمامًا عن كود تأكيد الأجهزة في devices.js وعن مفتاح
// التقارير المالية في fintestkey.js — نفس الفكرة (كود زمني) لكن جدول ومجال استخدام مختلف.
const D = require('./db');
const CODE_TTL_MS = 10 * 60 * 1000;   // 10 دقايق بالظبط حسب نص البند

D.db.exec(`CREATE TABLE IF NOT EXISTS bk_confirm_code (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, action TEXT NOT NULL,
  code TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT
)`);

function cleanup() { try { D.db.prepare("DELETE FROM bk_confirm_code WHERE expires_at < datetime('now','-1 day')").run(); } catch (e) {} }

async function requestCode(user, action, bad) {
  cleanup();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const now = new Date(), exp = new Date(now.getTime() + CODE_TTL_MS);
  D.db.prepare('INSERT INTO bk_confirm_code(username,action,code,created_at,expires_at) VALUES(?,?,?,?,?)').run(String(user.username).toLowerCase(), action, code, now.toISOString(), exp.toISOString());
  const email = String(user.email || '').trim();
  let mailOk = false;
  if (email && require('./mail').EMAIL_RE.test(email)) {
    try {
      mailOk = !!(await require('./mail').send([{ to: email, subject: 'كود تأكيد عملية نسخ احتياطي', text: 'كود تأكيد عملية (' + actionLabel(action) + ') على النسخ الاحتياطي: ' + code + '\nالكود صالح ١٠ دقائق ومرة واحدة فقط. إذا لم تكن أنت من طلب العملية، فغيّر كلمة سر حسابك فوراً وراجع سجل النشاط.' }]));
    } catch (e) { console.error('bkconfirm mail', e && e.message); mailOk = false; }
  }
  // إشعار فوري لكل حسابات المالك لحظة الطلب — مش بعد التنفيذ
  try {
    const owners = require('./backupx').ownerNames().map((x) => String(x).toLowerCase()).filter(Boolean);
    if (owners.length) {
      const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND LOWER(username) IN (" + owners.map(() => '?').join(',') + ")").all(...owners).map((r) => r.id);
      if (ids.length) require('./notify').notify(ids, { title: 'طلب تأكيد عملية نسخ احتياطي', body: (user.name || user.username) + ' (' + user.username + ') طلب كود تأكيد لعملية «' + actionLabel(action) + '» على النسخ الاحتياطي.', url: '/staff/#/settings', tag: 'bkconfirm-' + user.username + '-' + action + '-' + Date.now() , type: 'settings'});
    }
  } catch (e) { console.error('bkconfirm notify', e && e.message); }
  D.audit(user.username, 'bk_confirm_requested', 'settings', action, { mail_sent: mailOk });
  if (!mailOk) throw bad('يجب أن يكون على حسابك بريد مسجّل وصحيح حتى يصلك كود التأكيد. سجّله من ملفك الشخصي وجرّب مرة أخرى.');
  return { ok: true, expires_in_seconds: Math.round(CODE_TTL_MS / 1000) };
}

function verifyCode(user, action, code, bad) {
  cleanup();
  const un = String(user.username).toLowerCase(), c = String(code || '').trim();
  if (!/^\d{6}$/.test(c)) throw bad('اكتب كود التأكيد المكوّن من 6 أرقام الذي وصلك على إيميلك');
  const row = D.db.prepare("SELECT * FROM bk_confirm_code WHERE username=? AND action=? AND used_at IS NULL ORDER BY id DESC LIMIT 1").get(un, action);
  if (!row) throw bad('لا يوجد كود تأكيد مطلوب بعد. اطلب كوداً أولاً.');
  if (Date.parse(row.expires_at) < Date.now()) throw bad('الكود انتهت صلاحيته (10 دقايق). اطلب كود جديد.');
  if (row.code !== c) { D.audit(user.username, 'bk_confirm_wrong_code', 'settings', action, {}); throw bad('كود التأكيد غلط'); }
  D.db.prepare('UPDATE bk_confirm_code SET used_at=? WHERE id=?').run(new Date().toISOString(), row.id);
  D.audit(user.username, 'bk_confirm_verified', 'settings', action, {});
  return true;
}

function actionLabel(a) {
  return ({ restore: 'استرجاع نسخة', delete: 'حذف نسخة', get: 'تنزيل نسخة', run: 'إنشاء نسخة الآن', keypair_generate: 'تدوير مفتاح النسخة الليلية' })[a] || a;
}

module.exports = { requestCode, verifyCode, CODE_TTL_MS };
