'use strict';
// القرارات المتخذة لكل قسم (طلب المالك 49889978/49893080): نمط موحد لكل الأقسام (HR، سيلز، أوبريشن، حسابات، أسطول، إدارة).
// القرار مربوط بموضوع: موظف في الـHR، وفي باقي الأقسام موضوع حر (عميل/مورد/شاحنة/عملية...). سجل توثيقي: ما بيغيّرش بيانات النظام تلقائيًا.
const D = require('./db');
D.db.exec('CREATE TABLE IF NOT EXISTS dept_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, subject TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, details TEXT, status TEXT NOT NULL, decided_on TEXT, by TEXT, updated_at TEXT, created_at TEXT)');
if (!D.db.prepare('PRAGMA table_info(dept_decisions)').all().some(c => c.name === 'pct_set')) D.db.exec('ALTER TABLE dept_decisions ADD COLUMN pct_set INTEGER NOT NULL DEFAULT 0');
if (!D.db.prepare('PRAGMA table_info(dept_decisions)').all().some(c => c.name === 'pct')) D.db.exec('ALTER TABLE dept_decisions ADD COLUMN pct INTEGER NOT NULL DEFAULT 0');   // نسبة التنفيذ % (49899682)
// WP-27 §٩: مسؤول التنفيذ وتاريخ الاستحقاق — nullable للقرارات القديمة، وإجباري على الجديدة بس
if (!D.db.prepare('PRAGMA table_info(dept_decisions)').all().some(c => c.name === 'owner')) D.db.exec('ALTER TABLE dept_decisions ADD COLUMN owner TEXT');
if (!D.db.prepare('PRAGMA table_info(dept_decisions)').all().some(c => c.name === 'due_on')) D.db.exec('ALTER TABLE dept_decisions ADD COLUMN due_on TEXT');
const DONE = ['منفذ', 'ملغي'];
const today = () => new Date().toISOString().slice(0, 10);
const okDate = (v) => { if (!/^\d{4}-\d\d-\d\d$/.test(String(v || ''))) return false; const t = Date.parse(v + 'T00:00:00Z'); return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === v; };
const DD = require('./devdocs');
const { withPct } = DD;
const DEPTS = { executive: 'المدير التنفيذي', hr: 'شؤون الموظفين', sales: 'سيلز', operations: 'أوبريشن', accountant: 'الحسابات', data: 'الأسطول والموردين', marketing: 'تسويق', it: 'IT', admin: 'الإدارة' };   // 2026-12-09: التسويق وIT اتضافوا (devdocs عندها ٨ أقسام، وكانت صفحة الخطط بتطلع «القسم غير صحيح» لهم)
const KINDS = {
  hr: ['تعيين', 'تثبيت بعد التجربة', 'ترقية', 'نقل', 'تعديل راتب', 'إنذار', 'جزاء', 'إجازة استثنائية', 'إنهاء خدمة', 'أخرى'],
  executive: ['قرار إداري', 'أخرى'],
  sales: ['اعتماد خصم', 'اعتماد آجل', 'إيقاف تعامل', 'عرض خاص', 'أخرى'], operations: ['استثناء تشغيلي', 'تحويل نقلة', 'تحميل عجز', 'إيقاف شاحنة', 'أخرى'],
  accountant: ['اعتماد معالجة محاسبية', 'اعتماد مصروف', 'شطب مديونية', 'تسوية', 'أخرى'], data: ['اعتماد مورد', 'إيقاف مورد', 'تغيير مورد شاحنة', 'اعتماد سائق', 'أخرى'], marketing: ['قرار إداري', 'أخرى'], it: ['قرار إداري', 'أخرى'], admin: ['قرار إداري', 'تغيير سياسة', 'أخرى'] };
// الحالات مفتوحة (49897711): أي نص، والقائمة اقتراحات فقط
const STATUSES = ['مسودة', 'معتمد', 'منفذ', 'ملغي'];
const now = () => new Date().toISOString();
const list = (dept, subject) => {
  const t = today();
  return D.db.prepare('SELECT d.*, e.name subject_name FROM dept_decisions d LEFT JOIN employees e ON d.dept=\'hr\' AND e.code=d.subject WHERE d.dept=? ' + (subject ? 'AND d.subject=? ' : '') + 'ORDER BY d.id DESC').all(dept, ...(subject ? [subject] : [])).map(withPct).map((r) => Object.assign(r, {
    overdue: !!(r.due_on && r.due_on < t && !DONE.includes(String(r.status || ''))),   // التأخير غير الحالة: الحالة «معتمد» والتأخير «فات الاستحقاق»
    due_in_days: r.due_on ? Math.round((Date.parse(r.due_on + 'T00:00:00Z') - Date.parse(t + 'T00:00:00Z')) / 86400000) : null,
  }));
};
function save(b, by, bad) {
  const dept = String(b.dept || ''); if (!DEPTS[dept]) throw bad('القسم غير صحيح');
  const subject = String(b.subject || '').trim().slice(0, 120), kind = String(b.kind || ''), status = String(b.status || ''), title = String(b.title || '').trim().slice(0, 160), details = String(b.details || '').slice(0, 1500), on = String(b.decided_on || '').slice(0, 10), pctSet = b.pct !== '' && b.pct != null && b.pct !== 'auto' ? 1 : 0, pct = Math.max(0, Math.min(100, Math.round(+b.pct || 0)));
  const owner = String(b.owner || '').trim().slice(0, 120), due = String(b.due_on || '').slice(0, 10);
  if (!subject) throw bad(dept === 'hr' ? 'اختار الموظف' : 'اكتب موضوع القرار (اسم العميل/المورد/الشاحنة/العملية)');
  if (dept === 'hr' && !D.db.prepare('SELECT 1 FROM employees WHERE code=?').get(subject)) throw bad('اختار موظف صحيح');
  if (!KINDS[dept].includes(kind)) throw bad('نوع القرار غير صحيح'); if (!status || status.length > 40) throw bad('اكتب حالة القرار (حتى ٤٠ حرفًا)'); if (!title) throw bad('اكتب نص القرار'); if (on && !/^\d{4}-\d\d-\d\d$/.test(on)) throw bad('تاريخ القرار غير صحيح');
  if (due && !okDate(due)) throw bad('تاريخ الاستحقاق غير صحيح');
  if (!b.id) {   // إجباري على القرارات الجديدة بس — القديمة بتفضل شغالة زي ما هي
    if (!owner) throw bad('اكتب مسؤول تنفيذ القرار — القرار من غير مسؤول مش بيتنفذ.');
    if (!due) throw bad('حدد تاريخ استحقاق التنفيذ.');
  }
  if (b.id) { const r = D.db.prepare('SELECT * FROM dept_decisions WHERE id=? AND dept=?').get(+b.id, dept); if (!r) return null; D.db.prepare('UPDATE dept_decisions SET subject=?,kind=?,title=?,details=?,status=?,decided_on=?,pct=?,pct_set=?,owner=?,due_on=?,by=?,updated_at=? WHERE id=?').run(subject, kind, title, details, status, on, pct, pctSet, owner || r.owner || null, due || r.due_on || null, by, now(), r.id); return { id: r.id, dept, subject, kind, status, from: r.status }; }
  const i = D.db.prepare('INSERT INTO dept_decisions(dept,subject,kind,title,details,status,decided_on,pct,pct_set,owner,due_on,by,updated_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(dept, subject, kind, title, details, status, on, pct, pctSet, owner, due, by, now(), now()); return { id: Number(i.lastInsertRowid), dept, subject, kind, status };
}
// مين يشوف/يسجّل قرارات قسم: المدير والتنفيذي لكل الأقسام، ومسؤول الـHR للـHR، وكل دور لقسمه
const canUse = (u, dept) => DD.can(u, dept, 'read'), canWrite = (u, dept) => DD.can(u, dept, 'dec');
module.exports = { canWrite, DEPTS, KINDS, STATUSES, list, save, canUse };
