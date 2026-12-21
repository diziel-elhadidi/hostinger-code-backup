'use strict';
// viewlog.js — سجل «من شاف إيه» (بند UJ-SC-06).
//
// ليه: actlog بيسجل الأفعال (إنشاء/تعديل/حذف) وdocacl بيسجل وصول المستندات. اللي كان ناقص هو
// **قراءة الكيانات الحساسة**: مين فتح العميل ده، مين شاف الفاتورة دي، مين قرأ ملف الموظف.
// ده سؤال بيتسأل بعد حادثة («مين شاف الفاتورة دي؟») ومكانش ليه جواب.
//
// القواعد:
//   - السجل **إضافة بس**: مفيش تعديل ولا حذف (مشغلات بترفض) — سجل بيتعدّل مش سجل.
//   - **تجميع**: نفس المستخدم على نفس الكيان/الكود خلال WINDOW_MS بيتسجل مرة واحدة (تحديث العدّاد
//     ممنوع لأن الصفوف append-only، فبنسجل صف جديد بس لو عدّى النافذة). ده بيمنع آلاف الصفوف من تحديث الشاشة.
//   - **مش بيفشل الطلب**: أي خطأ في التسجيل بيتسجل في اللوج ومش بيرمي — القراءة نفسها مش تتوقف على السجل.
//   - الكيانات المسجلة قايمة مقفولة (ENTITY) — مش أي حاجة تتسجل.
const D = require('./db');

const WINDOW_MS = 60 * 1000;
const ENTITY = new Set(['client', 'invoice', 'document', 'employee', 'party', 'trip', 'driver', 'truck', 'payroll', 'contract']);
let ready = false;

function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS view_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    username TEXT,
    role TEXT,
    entity TEXT NOT NULL,
    code TEXT,
    detail TEXT,
    ip TEXT
  )`);
  try { D.db.exec("CREATE INDEX IF NOT EXISTS view_log_entity ON view_log(entity, code, id)"); } catch (e) {}
  try { D.db.exec("CREATE INDEX IF NOT EXISTS view_log_user ON view_log(username, id)"); } catch (e) {}
  try {
    D.db.exec("CREATE TRIGGER IF NOT EXISTS view_log_no_update BEFORE UPDATE ON view_log BEGIN SELECT RAISE(ABORT,'view_log is append-only'); END");
    D.db.exec("CREATE TRIGGER IF NOT EXISTS view_log_no_delete BEFORE DELETE ON view_log BEGIN SELECT RAISE(ABORT,'view_log is append-only'); END");
  } catch (e) { try { require('./procsafe').note('viewlog_triggers', e, { where: 'viewlog:ensure' }); } catch (e2) {} }
  ready = true;
}

// ملاحظة قراءة. بترجع true لو اتسجلت، false لو اتجمّعت أو اتخطّت.
function note(opts) {
  const o = opts || {};
  const entity = String(o.entity || '').trim();
  if (!ENTITY.has(entity)) return false;
  const username = String((o.user && o.user.username) || o.username || '').trim();
  if (!username) return false;   // قراءة بلا هوية مش سؤال بيتسأل
  ensure();
  const code = String(o.code == null ? '' : o.code).slice(0, 80);
  try {
    const last = D.db.prepare('SELECT at FROM view_log WHERE username=? AND entity=? AND COALESCE(code,\'\')=? ORDER BY id DESC LIMIT 1').get(username, entity, code);
    if (last && Date.now() - Date.parse(last.at) < WINDOW_MS) return false;
  } catch (e) { /* الجدول جديد — نسجل */ }
  try {
    D.db.prepare('INSERT INTO view_log(at,username,role,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)')
      .run(D.now ? D.now() : new Date().toISOString(), username, String((o.user && o.user.role) || o.role || ''), entity, code,
        String(o.detail == null ? '' : o.detail).slice(0, 200), String(o.ip || '').slice(0, 60));
    return true;
  } catch (e) {
    try { require('./procsafe').note('viewlog_write', e, { where: 'viewlog:note', entity }); } catch (e2) {}
    return false;
  }
}

// قراءة السجل: فلترة بالكيان/الكود/المستخدم، الأحدث الأول.
function recent(q) {
  const o = q || {};
  ensure();
  const w = []; const v = [];
  if (o.entity) { w.push('entity=?'); v.push(String(o.entity)); }
  if (o.code) { w.push('code=?'); v.push(String(o.code)); }
  if (o.username) { w.push('LOWER(username)=?'); v.push(String(o.username).toLowerCase()); }
  if (o.since) { w.push('at>=?'); v.push(String(o.since)); }
  const lim = Math.min(Math.max(Number(o.limit) || 200, 1), 1000);
  return D.db.prepare('SELECT id,at,username,role,entity,code,detail,ip FROM view_log' + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ' + lim).all(...v);
}

// إحصائية سريعة: مين شاف الكيان ده وكام مرة
function byUser(entity, code) {
  ensure();
  const w = ['entity=?']; const v = [String(entity)];
  if (code) { w.push('code=?'); v.push(String(code)); }
  return D.db.prepare('SELECT username, COUNT(*) n, MAX(at) last_at FROM view_log WHERE ' + w.join(' AND ') + ' GROUP BY username ORDER BY n DESC').all(...v);
}

module.exports = { ensure, note, recent, byUser, ENTITY, WINDOW_MS };
