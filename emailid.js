'use strict';
// emailid.js — هوية الإيميل: مقارنة واحدة لكل المسارات (UJ-AUTH-08 · ١ يناير ٢٠٢٧)
// الإيميل معرّف حساب، فالتكرار بيتقاس بعد trim + lowercase. قبل كده كان فيه مسار واحد
// بيقارن `WHERE email=?` (حساس لحالة الأحرف) وباقي المسارات `lower(email)=?` ⇒ نفس الإيميل
// بيتسجل على حسابين، وبعدها الدخول/الاسترجاع بالإيميل بيرجع «مسجل على أكثر من حساب».
function norm(email) { return String(email == null ? '' : email).trim().toLowerCase(); }

// بيرجّع صف الحساب اللي ماسك الإيميل ده (غير excludeUserId)، أو null.
function takenBy(email, excludeUserId) {
  const e = norm(email);
  if (!e) return null;
  const ex = String(excludeUserId == null ? '' : excludeUserId);
  const rows = require('./db').db.prepare('SELECT id, username FROM users WHERE lower(email)=?').all(e);
  for (const r of rows) if (String(r.id) !== ex) return r;
  return null;
}

module.exports = { norm, takenBy };
