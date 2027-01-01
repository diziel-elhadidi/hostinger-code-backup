'use strict';
// مستندات التطوير (طلب المالك 49884059/49885119): مواصفات، قرارات، باتشات، أدلة تشغيل، تقارير اختبار، خطط، وحالة كل مستند بالنسبة للتطوير.
// ليس للمستندات التشغيلية ولا القانونية (تلك لها أماكنها). معزول في جدول وحده.
const D = require('./db');
D.db.exec('CREATE TABLE IF NOT EXISTS dev_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, link TEXT, note TEXT, role TEXT NOT NULL DEFAULT \'all\', updated_by TEXT, updated_at TEXT, created_at TEXT)');
if (!D.db.prepare('PRAGMA table_info(dev_docs)').all().some(c => c.name === 'role')) D.db.exec("ALTER TABLE dev_docs ADD COLUMN role TEXT NOT NULL DEFAULT 'all'");
if (!D.db.prepare('PRAGMA table_info(dev_docs)').all().some(c => c.name === 'pct')) D.db.exec('ALTER TABLE dev_docs ADD COLUMN pct INTEGER NOT NULL DEFAULT 0');
if (!D.db.prepare('PRAGMA table_info(dev_docs)').all().some(c => c.name === 'pct_set')) D.db.exec('ALTER TABLE dev_docs ADD COLUMN pct_set INTEGER NOT NULL DEFAULT 0');   // نسبة التنفيذ % لكل بند (49899682)
const ROLES = { all: 'كل الأدوار', admin: 'مدير النظام', executive: 'مدير تنفيذي', sales: 'سيلز', marketing: 'تسويق', operations: 'أوبريشن', accountant: 'محاسب', finance: 'مالي', data: 'مسؤول بيانات الأسطول', hr: 'شؤون الموظفين (HR): الموظفين الجدد والتعيين', it: 'IT' };   // p57: ٨ أقسام بقرار المالك (التسويق وIT اتضافوا)   // صفحة مستندات لكل دور مهم
const KINDS = ['مواصفات', 'قرارات', 'باتش', 'دليل تشغيل', 'تقرير اختبار', 'خطة وخارطة طريق', 'مصفوفة صلاحيات'];
// الحالات مفتوحة (طلب المالك 49897711): أي نص، والقائمة دي مجرد اقتراحات
const STATUSES = ['جديد', 'قيد المراجعة', 'معتمد', 'قيد التنفيذ', 'تحت الرفع', 'تم الرفع', 'منفذ', 'مؤجل', 'ملغي'];
// مسؤول القسم ومسؤولينه الفرعيين بصلاحيات (49908555، 49909700): مسؤول القسم صلاحياته كاملة على قوائم قسمه ويعيّن فرعيين،
// والفرعي له صلاحيات محددة (إضافة / تعديل / حذف / تسجيل قرارات). المدير والتنفيذي فوق الكل ويعيّنوا مسؤولي الأقسام.
D.db.exec('CREATE TABLE IF NOT EXISTS dept_staff (dept TEXT NOT NULL, username TEXT NOT NULL, level TEXT NOT NULL, p_add INTEGER NOT NULL DEFAULT 0, p_edit INTEGER NOT NULL DEFAULT 0, p_del INTEGER NOT NULL DEFAULT 0, p_dec INTEGER NOT NULL DEFAULT 0, set_by TEXT, set_at TEXT, PRIMARY KEY(dept, username))');
const isMgr = (u) => ['admin', 'executive'].includes(u.role);
// بند ٧ (قرار محمد عبر Main 2026-12-10): كل دور يشوف بنود قسمه — مديري الأقسام بيربطوا بقسمهم
const ROLE_DEPT = { fin_mgr: 'finance', acc_mgr: 'accountant' };
const staffRow = (u, dept) => D.db.prepare('SELECT * FROM dept_staff WHERE dept=? AND username=?').get(dept, u.username);
// الإجراءات: read, add, edit, del, dec (قرارات), manage (تعيين فرعيين)
function can(u, dept, act) {
  if (isMgr(u)) return true; if (!ROLES[dept] || dept === 'all') return act === 'read' && dept === 'all';
  const s = staffRow(u, dept);
  if (act === 'read') return !!s || u.role === dept || ROLE_DEPT[u.role] === dept || (dept === 'hr' && !!u.hr_officer);
  if (!s) return false; if (s.level === 'owner') return true;
  return act === 'add' ? !!s.p_add : act === 'edit' ? !!s.p_edit : act === 'del' ? !!s.p_del : act === 'dec' ? !!s.p_dec : false;
}
const visibleDepts = (u) => Object.keys(ROLES).filter(k => can(u, k, 'read'));
const staffList = () => { const out = {}; for (const r of D.db.prepare('SELECT s.*, u.name FROM dept_staff s LEFT JOIN users u ON u.username=s.username ORDER BY s.level DESC, s.set_at').all()) (out[r.dept] = out[r.dept] || []).push(r); return out; };
function setStaff(u, b, bad) {
  const dept = String(b.dept || ''), un = String(b.username || ''), level = b.level === 'owner' ? 'owner' : 'sub';
  if (!ROLES[dept] || dept === 'all') throw bad('القسم غير صحيح'); if (!D.db.prepare('SELECT 1 FROM users WHERE username=? AND active=1').get(un)) throw bad('المستخدم غير موجود أو معطّل');
  const mgr = isMgr(u); if (!mgr && !(can(u, dept, 'read') && (staffRow(u, dept) || {}).level === 'owner')) throw bad('تعيين المسؤولين لمسؤول القسم أو للمدير فقط');
  if (!mgr && level === 'owner') throw bad('تعيين مسؤول القسم الأساسي للمدير أو المدير التنفيذي فقط');
  const ex = staffRow({ username: un }, dept); if (!mgr && ex && ex.level === 'owner') throw bad('مسؤول القسم الأساسي ما يتعدلش إلا من المدير');
  const f = (k) => (level === 'owner' || b[k] ? 1 : 0);
  D.db.prepare('INSERT INTO dept_staff(dept,username,level,p_add,p_edit,p_del,p_dec,set_by,set_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(dept,username) DO UPDATE SET level=excluded.level,p_add=excluded.p_add,p_edit=excluded.p_edit,p_del=excluded.p_del,p_dec=excluded.p_dec,set_by=excluded.set_by,set_at=excluded.set_at').run(dept, un, level, f('p_add'), f('p_edit'), f('p_del'), f('p_dec'), u.username, now());
  return { dept, username: un, level };
}
function removeStaff(u, dept, un, bad) {
  const mgr = isMgr(u); const ex = staffRow({ username: un }, dept); if (!ex) return 0;
  if (!mgr && !((staffRow(u, dept) || {}).level === 'owner' && ex.level === 'sub')) throw bad('غير مسموح لك بإزالة هذا المسؤول');
  return D.db.prepare('DELETE FROM dept_staff WHERE dept=? AND username=?').run(dept, un).changes;
}
// نسبة التنفيذ التلقائية من كلمات الحالة (موافقة المالك 49912786) مع تجاوز يدوي لكل بند. null = ملغي (يُستبعد من متوسط القائمة).
function autoPct(status) {
  const s = String(status || '');
  if (/ملغ|ملغي/.test(s)) return null; if (/تحت الرفع/.test(s)) return 90; if (/^غير|لم ي|مش /.test(s)) return 0;
  if (/منفذ|مكتمل|اكتمل|تم التنفيذ|تم |خلص|منتهي/.test(s)) return 100; if (/قيد التنفيذ|جاري|شغال/.test(s)) return 60; if (/معتمد|موافق/.test(s)) return 40; if (/مراجعة|بانتظار|مستني|انتظار/.test(s)) return 20; return 0;
}
const withPct = (r) => Object.assign(r, { pct_auto: !r.pct_set, pct_eff: r.pct_set ? r.pct : autoPct(r.status) });
// ملفات فعلية لكل مستند (PDF، صور، Word، Excel، نص): بتتخزن في مجلد files بنفس ضوابط المرفقات (نوع وحجم 8 ميجا وتوقيع الملف)
D.db.exec('CREATE TABLE IF NOT EXISTS dev_doc_files (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, by TEXT, at TEXT)');
D.db.exec('CREATE INDEX IF NOT EXISTS dev_doc_files_doc ON dev_doc_files(doc_id)');
const filesOf = (docId) => D.db.prepare('SELECT id,name,mime,size,by,at FROM dev_doc_files WHERE doc_id=? ORDER BY id DESC').all(+docId);
const fileCounts = () => Object.fromEntries(D.db.prepare('SELECT doc_id, COUNT(*) n FROM dev_doc_files GROUP BY doc_id').all().map(r => [r.doc_id, r.n]));
const now = () => new Date().toISOString();
function seed() {
  if (D.db.prepare('SELECT COUNT(*) n FROM dev_docs').get().n) return;
  const ins = D.db.prepare('INSERT INTO dev_docs(title,kind,status,link,note,role,updated_by,updated_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)'); const t = now();
  for (const [a, b, c, n] of [['قرارات ديزل (سجل قرارات المالك)', 'قرارات', 'قيد التنفيذ', 'القرارات بتتنفذ باتش باتش'], ['خطة إغلاق العيوب (١٢٦ بندًا)', 'خطة وخارطة طريق', 'قيد التنفيذ', 'تطبيق الهاتف (٢٣ بندًا) مرحلة لاحقة'], ['مصفوفة المستشارين الأربعة', 'مصفوفة صلاحيات', 'قيد المراجعة', 'بتتعرض على المستشارين مرة واحدة'], ['موديول OTP/2FA كمنتج قابل للبيع', 'خطة وخارطة طريق', 'مؤجل', 'REQ-A50، مرحلة استراتيجية لاحقة'], ['قالب التصميم B', 'مواصفات', 'معتمد', 'يُدمج في آخر خطوة بعد باتشات app.js وstyle.css']]) ins.run(a, b, c, '', n, 'admin', 'النظام', t, t);
}
seed();
const all = (roles) => D.db.prepare('SELECT * FROM dev_docs ' + (roles ? 'WHERE role IN (\'all\'' + roles.map(() => ',?').join('') + ') ' : '') + 'ORDER BY CASE status WHEN \'قيد التنفيذ\' THEN 0 WHEN \'قيد المراجعة\' THEN 1 WHEN \'جديد\' THEN 2 WHEN \'معتمد\' THEN 3 WHEN \'مؤجل\' THEN 4 WHEN \'منفذ\' THEN 5 ELSE 6 END, id DESC').all(...(roles || [])).map(withPct).map(function (r) { return Object.assign(r, { files: (this[r.id] || 0) }); }, fileCounts());
function save(b, by, bad) {
  const title = String(b.title || '').trim().slice(0, 160), kind = String(b.kind || ''), status = String(b.status || ''), link = String(b.link || '').trim().slice(0, 400), note = String(b.note || '').slice(0, 800), role = String(b.role || 'all'), pctSet = b.pct !== '' && b.pct != null && b.pct !== 'auto' ? 1 : 0, pct = Math.max(0, Math.min(100, Math.round(+b.pct || 0)));
  if (!ROLES[role]) throw bad('الدور غير صحيح');
  if (!title) throw bad('اكتب اسم المستند'); if (!KINDS.includes(kind)) throw bad('نوع المستند غير صحيح'); if (!status || status.length > 40) throw bad('اكتب حالة المستند (حتى ٤٠ حرفًا)');
  if (link && !/^(https?:\/\/|\/)/i.test(link)) throw bad('يجب أن يبدأ الرابط بـ http أو /');
  if (b.id) { const r = D.db.prepare('SELECT * FROM dev_docs WHERE id=?').get(+b.id); if (!r) return null; D.db.prepare('UPDATE dev_docs SET title=?,kind=?,status=?,link=?,note=?,role=?,pct=?,pct_set=?,updated_by=?,updated_at=? WHERE id=?').run(title, kind, status, link, note, role, pct, pctSet, by, now(), r.id); return { before: r, id: r.id, title, status }; }
  const i = D.db.prepare('INSERT INTO dev_docs(title,kind,status,link,note,role,pct,pct_set,updated_by,updated_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(title, kind, status, link, note, role, pct, pctSet, by, now(), now()); return { id: Number(i.lastInsertRowid), title, status };
}
const remove = (id) => { const EX = require('./extras'); for (const f of D.db.prepare('SELECT stored FROM dev_doc_files WHERE doc_id=?').all(+id)) EX.removeStored(f.stored); D.db.prepare('DELETE FROM dev_doc_files WHERE doc_id=?').run(+id); return D.db.prepare('DELETE FROM dev_docs WHERE id=?').run(+id).changes; };
const addFile = (docId, b, by, bad) => { const EX = require('./extras'); const f = EX.storeUpload(b.name, b.data, bad); const i = D.db.prepare('INSERT INTO dev_doc_files(doc_id,name,mime,size,stored,by,at) VALUES(?,?,?,?,?,?,?)').run(+docId, f.name, f.mime, f.size, f.stored, by, now()); return { id: Number(i.lastInsertRowid), name: f.name, size: f.size }; };
const fileRow = (fid) => D.db.prepare('SELECT f.*, d.role FROM dev_doc_files f JOIN dev_docs d ON d.id=f.doc_id WHERE f.id=?').get(+fid);
const removeFile = (fid) => { const r = D.db.prepare('SELECT stored FROM dev_doc_files WHERE id=?').get(+fid); if (!r) return 0; require('./extras').removeStored(r.stored); return D.db.prepare('DELETE FROM dev_doc_files WHERE id=?').run(+fid).changes; };
module.exports = { filesOf, addFile, fileRow, removeFile, autoPct, withPct, can, visibleDepts, staffList, setStaff, removeStaff, isMgr, ROLES, KINDS, STATUSES, all, save, remove };
