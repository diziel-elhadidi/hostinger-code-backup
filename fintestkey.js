'use strict';
// بند 433: التقارير المالية على بيئة التيست بس محجوبة افتراضيًا خلف «مفتاح» مؤقت —
// ساعة واحدة من التفعيل وبعدها بيقفل نفسه تلقائيًا (مفيش حاجة بتتمسح، مجرد انتهاء صلاحية).
// وقت ما يكون شغال، شريط أحمر ثابت ظاهر لكل حد داخل عالنظام يفكّره إن تقارير مالية حقيقية مكشوفة على سيرفر تيست.
// ملاحظة نطاق: الموديول ده شغال على بيئة التيست بس (D.isTestEnv()==true). على البرود مفيش بوابة زيادة هنا —
// الصلاحيات العادية (M.FINANCE / fin_permits / partnergrants) هي اللي بتتحكم زي ما هي، من غير تغيير.
const D = require('./db');

const ON = () => { try { return !!D.isTestEnv(); } catch (e) { return false; } };
const HOUR_MS = 60 * 60 * 1000;

D.db.exec(`CREATE TABLE IF NOT EXISTS fin_test_key (
  id INTEGER PRIMARY KEY CHECK (id=1),
  active INTEGER NOT NULL DEFAULT 0,
  granted_by TEXT,
  granted_at TEXT,
  expires_at TEXT
)`);

function row() { return D.db.prepare('SELECT * FROM fin_test_key WHERE id=1').get() || null; }

// بيرجع حالة المفتاح دلوقتي، وبيطفّيه تلقائيًا (active=0) لو الوقت عدّى — من غير ما يمسح سجل آخر تفعيل.
function status() {
  const r = row();
  if (!r || !r.active) return { active: false, expires_at: (r && r.expires_at) || null, granted_by: (r && r.granted_by) || null };
  const now = Date.now(), exp = Date.parse(r.expires_at || '') || 0;
  if (!exp || now >= exp) {
    D.db.prepare('UPDATE fin_test_key SET active=0 WHERE id=1').run();
    return { active: false, expired: true, expires_at: r.expires_at, granted_by: r.granted_by };
  }
  return { active: true, expires_at: r.expires_at, granted_by: r.granted_by, granted_at: r.granted_at, remaining_seconds: Math.round((exp - now) / 1000) };
}

function activate(user, bad) {
  if (!ON()) { const e = new Error('هذا المفتاح لبيئة الاختبار فقط'); e.code = 'FTK_TEST_ONLY'; throw bad ? bad(e.message) : e; }
  const now = new Date(), exp = new Date(now.getTime() + HOUR_MS);
  D.db.prepare('INSERT INTO fin_test_key(id,active,granted_by,granted_at,expires_at) VALUES(1,1,?,?,?) ON CONFLICT(id) DO UPDATE SET active=1, granted_by=excluded.granted_by, granted_at=excluded.granted_at, expires_at=excluded.expires_at')
    .run(user.username, now.toISOString(), exp.toISOString());
  D.audit(user.username, 'fin_test_key_activate', 'settings', 'fin_test_key', { expires_at: exp.toISOString() });
  return status();
}

function deactivate(user) {
  D.db.prepare('UPDATE fin_test_key SET active=0 WHERE id=1').run();
  D.audit(user.username, 'fin_test_key_deactivate', 'settings', 'fin_test_key', {});
  return status();
}

// بتتنادى أول سطر في أي راوت تقرير مالي حساس. على التيست: بترفض لو المفتاح مقفول/منتهي. على البرود: بترجع من غير أي تأثير.
function requireActive(forbid) {
  if (!ON()) return;
  const s = status();
  if (!s.active) throw forbid('التقارير المالية مقفولة على بيئة التيست — فعّل المفتاح من شاشة الإعدادات (ساعة واحدة) ثم حاول مرة أخرى.');
}

async function route({ res, method, p, u, send, forbid }) {
  if (p[0] !== 'fin-test-key') return false;
  if (!ON()) throw forbid('هذا المفتاح لبيئة الاختبار فقط');
  if (method === 'GET') return send(res, 200, status()), true;
  if (method === 'POST' && p[1] === 'activate') { if (u.role !== 'admin') throw forbid('تفعيل مفتاح التقارير المالية لمدير النظام فقط'); return send(res, 200, activate(u)), true; }
  if (method === 'POST' && p[1] === 'deactivate') { if (u.role !== 'admin') throw forbid('إيقاف مفتاح التقارير المالية لمدير النظام فقط'); return send(res, 200, deactivate(u)), true; }
  return false;
}

module.exports = { ON, status, activate, deactivate, requireActive, route };
