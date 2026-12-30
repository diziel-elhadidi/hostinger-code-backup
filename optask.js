// 2026-12-13 (محمد): مهمة أوتوماتيك لكل عملية/طلب — السيرفر بيستخدم مرجعها لكتابات السواق والعميل
const D = require('./db');
const OPEN = ['جديدة', 'قيد التنفيذ', 'بانتظار الاعتماد'];
function nextCode() {
  const r = D.db.prepare("SELECT code FROM tasks WHERE code LIKE 'TK-%' ORDER BY CAST(substr(code,4) AS INTEGER) DESC LIMIT 1").get();
  const n = r ? parseInt(String(r.code).slice(3), 10) : 0;
  return 'TK-' + String((isNaN(n) ? 0 : n) + 1).padStart(3, '0');
}
function openFor(key) {
  try { return D.db.prepare("SELECT code FROM tasks WHERE (auto_key = ? OR auto_key LIKE ?) AND status IN ('جديدة','قيد التنفيذ','بانتظار الاعتماد') ORDER BY id DESC LIMIT 1").get(key, key + '#%') || null; } catch (e) { return null; }
}
function activeOpForDriver(uid) {
  try {
    const dr = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(uid); if (!dr) return null;
    const r = D.db.prepare("SELECT code FROM operations WHERE driver=? AND status IN ('جديدة','جاري التنفيذ','تم التحميل','في الطريق') ORDER BY start_date DESC, id DESC LIMIT 1").get(String(dr.code));
    return r ? String(r.code) : null;
  } catch (e) { return null; }
}
function resolve(p, u) {
  const a = String((p && p[0]) || ''), b = String((p && p[1]) || ''), c = String((p && p[2]) || '');
  if (a === 'operations' && b) return { key: 'op:' + b, code: b };
  if (a === 'offers' && b) return { key: 'offer:' + b, code: b };
  if (a === 'driver') {
    if (b === 'ops' && c) return { key: 'op:' + c, code: c };
    if (u && u.id != null) { const op = activeOpForDriver(u.id); if (op) return { key: 'op:' + op, code: op }; }
    return null;
  }
  if (a === 'portal' && /^OP-/.test(b)) return { key: 'op:' + b, code: b };
  return null;
}
function ensure(key) {
  const have = openFor(key); if (have) return String(have.code);
  let operation = null, offer = null, title, req, out, recv, close, kind, who;
  if (key.indexOf('op:') === 0) {
    operation = key.slice(3);
    const o = D.db.prepare('SELECT code,driver,truck,start_date,status FROM operations WHERE code=?').get(operation) || {};
    kind = 'تشغيل رحلة'; who = 'العمليات';
    title = 'رحلة ' + operation;
    req = 'رحلة ' + operation + ' — سائق ' + (o.driver || 'غير محدد') + ' · شاحنة ' + (o.truck || 'غير محددة') + ' · ' + (o.start_date || 'بدون تاريخ');
    out = 'تسليم العملية ' + operation + ' + POD'; recv = 'العمليات'; close = 'POD أو الفاتورة';
  } else {
    offer = key.slice(6);
    kind = 'طلب سعر'; who = 'المبيعات';
    title = 'طلب ' + offer;
    req = 'طلب سعر ' + offer;
    out = 'قبول أو رفض العميل للطلب ' + offer; recv = 'المبيعات'; close = 'قبول العميل أو رفضه';
  }
  const now = (typeof D.now === 'function') ? D.now() : new Date().toISOString();
  const code = nextCode();
  try {
    D.db.prepare("INSERT INTO tasks(code,title,kind,assignee,status,details,operation,req_text,sec_audience,sec_sensitive,sec_level,close_criteria,origin_source,origin_ref,target_output,target_receiver,created_at,updated_at,created_by,auto_key,fields_auto,dept,verified_at,verified_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(code, title, kind, who, 'جديدة', req, operation, req, who, 'لا', 'عادي', close, (operation ? 'العملية ' : 'الطلب ') + (operation || offer), (operation || offer), out, recv, now, now, 'النظام (مهمة العملية)', key + '#' + Date.now(), 'all', (operation ? 'التشغيل' : 'المبيعات والعملاء'), now, 'النظام (تلقائي)');
  } catch (e) { const h = openFor(key); if (h) return String(h.code); throw e; }
  try { D.db.prepare("INSERT INTO audit(at,user,action,entity,code,detail,executor,task_ref) VALUES(datetime('now'),?,?,?,?,?,?,?)").run('system', 'autofill', 'tasks', code, JSON.stringify({ why: 'auto task per ' + (operation ? 'operation' : 'offer'), key, fields: 'all' }), 'agent', code); } catch (e) {}
  return code;
}
function deptOfRef(ref) {   // 2026-12-19 (قاعدة المالك): مهمة التعديل الآلي بتاخد قسم الشاشة اللي اتعدلت
  const r = String(ref || '');
  if (r.indexOf('/it-perms') === 0 || r.indexOf('/backup-x') === 0) return 'الأمن والـIT';
  if (r.indexOf('/client-errors') === 0) return 'الكود';
  if (r.indexOf('/driver-accounts') === 0) return 'الأسطول';
  if (r.indexOf('/operations') === 0) return 'التشغيل';
  if (r.indexOf('/expenses') === 0) return 'المالية والتحصيل';
  return 'غير مصنّف';
}
function ensureEdit(title, ref) {
  const t = String(title || '').trim() || 'تعديل آلي';
  // 2026-12-20: ref ممكن يكون كائن — String(كائن) بيطلع [object Object] والمفتاح بيبقى مش مقروء.
  const _refId = (ref && typeof ref === 'object')
    ? [ref.entity || ref.kind || ref.table || '', ref.code || ref.id || ref.key || ''].filter(Boolean).join(':')
    : String(ref || '');
  const key = 'edit:' + _refId + '#' + Date.now();
  const now = (typeof D.now === 'function') ? D.now() : new Date().toISOString();
  const code = nextCode();
  D.db.prepare("INSERT INTO tasks(code,title,kind,assignee,status,details,req_text,sec_audience,sec_sensitive,sec_level,close_criteria,origin_source,origin_ref,target_output,target_receiver,created_at,updated_at,created_by,auto_key,dept,verified_at,verified_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(code, t.slice(0, 160), 'تعديل آلي', 'الواجهة', 'جديدة', t, t, 'الواجهة', 'لا', 'عادي', 'حفظ التعديل', 'الواجهة', String(ref || ''), 'تعديل محفوظ', 'الواجهة', now, now, 'النظام (تعديل آلي)', key, deptOfRef(ref), now, 'النظام (تلقائي)');
  try { D.db.prepare("INSERT INTO audit(at,user,action,entity,code,detail,executor,task_ref) VALUES(datetime('now'),?,?,?,?,?,?,?)").run('system', 'autocreate', 'tasks', code, JSON.stringify({ why: 'auto task for a UI edit', path: ref }), 'agent', code); } catch (e) {}
  return code;
}
module.exports = { resolve, ensure, ensureEdit, deptOfRef };

