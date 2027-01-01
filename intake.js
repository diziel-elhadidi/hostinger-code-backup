'use strict';
// intake.js — 2026-12-13 (محمد): استقبال رسائل تيليجرام كطلبات/مهام. مفتاح ثابت في الهيدر X-Intake-Key.
const D = require('./db');
const REQ = ['req_text','sec_audience','sec_sensitive','sec_level','close_criteria','origin_source','origin_ref','target_output','target_receiver'];
const LABEL = { req_text:'المتطلبات المكتوبة', sec_audience:'مين يشوف المهمة', sec_sensitive:'فيها بيانات حساسة؟', sec_level:'مستوى الحساسية', close_criteria:'معيار الإقفال', origin_source:'مصدر الطلب', origin_ref:'الكيان المرتبط', target_output:'الناتج المطلوب', target_receiver:'مين يستلمه' };
function keyOk(req) {
  let k = ''; try { const r = D.db.prepare("SELECT v FROM settings WHERE k='intake_key'").get(); k = r ? String(r.v || '').replace(/^"|"$/g, '') : ''; } catch (e) { return false; }
  const got = String(req.headers['x-intake-key'] || '').trim();
  return !!k && got.length === k.length && got === k;
}
async function route({ req, res, p, method, send, readBody }) {
  if (p[0] !== 'intake') return false;
  if (method !== 'POST') { send(res, 405, { error: 'POST فقط' }); return true; }
  if (!keyOk(req)) { send(res, 401, { error: 'مفتاح الدخول (X-Intake-Key) غلط أو ناقص' }); return true; }
  let b = {}; try { b = await readBody(req, 200000) || {}; } catch (e) { send(res, 400, { error: 'الجسم ليس JSON صالحًا' }); return true; }
  const text = String(b.text || '').trim().slice(0, 4000);
  if (!text) { send(res, 400, { error: 'text مطلوب' }); return true; }
  const msgId = b.telegram_message_id == null ? null : String(b.telegram_message_id).slice(0, 40);
  if (msgId) { const dup = D.db.prepare('SELECT id,task_code,status FROM intake_requests WHERE telegram_message_id=?').get(msgId); if (dup) { send(res, 200, { ok: true, duplicate: true, id: dup.id, status: dup.status, task_code: dup.task_code || null }); return true; } }
  const t = (b.task && typeof b.task === 'object') ? b.task : {};
  const val = (k) => String(t[k] == null ? '' : t[k]).trim();
  const missing = REQ.filter(k => !val(k)).map(k => LABEL[k]);
  const link = msgId ? ('https://t.me/c/' + String(b.chat_id || '') + '/' + msgId) : null;
  const now = new Date().toISOString();
  if (missing.length) {
    const r = D.db.prepare('INSERT INTO intake_requests(source,telegram_message_id,chat_id,sender,text,sent_at,kind,status,task_code,missing,link,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run('telegram', msgId, String(b.chat_id || ''), String(b.sender || ''), text, String(b.sent_at || now), String(b.kind || 'طلب'), 'مسودة طلب', null, missing.join(' · '), link, now, 'intake');
    send(res, 200, { ok: true, id: Number(r.lastInsertRowid), status: 'مسودة طلب', task_code: null, missing, link });
    return true;
  }
  const EMP = String(t.assignee || '').trim();
  if (!EMP) { send(res, 400, { error: 'assignee (كود الموظف المنفذ) مطلوب لكي تُفتح المهمة' }); return true; }
  const emp = D.db.prepare('SELECT code,dept FROM employees WHERE code=?').get(EMP);
  if (!emp) { send(res, 400, { error: 'كود الموظف غير موجود: ' + EMP }); return true; }
  const mx = D.db.prepare("SELECT COALESCE(MAX(CAST(SUBSTR(code,4) AS INTEGER)),0) c FROM tasks WHERE code LIKE 'TK-%'").get().c;
  const code = 'TK-' + String(mx + 1).padStart(3, '0');
  const empDept = String((emp && emp.dept) || '').trim() || 'غير مصنّف';   // 2026-12-19 (قاعدة المالك): قسم الطلب الوارد = قسم الموظف المكلّف
  D.db.prepare('INSERT INTO tasks(code,title,kind,assignee,status,details,req_text,sec_audience,sec_sensitive,sec_level,close_criteria,origin_source,origin_ref,target_output,target_receiver,requested_by,created_at,created_by,dept,verified_at,verified_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, String(t.title || text.slice(0, 120)), 'وظيفة دور', EMP, 'جديدة', String(t.details || ''), val('req_text'), val('sec_audience'), val('sec_sensitive'), val('sec_level'), val('close_criteria'), val('origin_source'), val('origin_ref'), val('target_output'), val('target_receiver'), 'intake', now, 'intake', empDept, now, 'النظام (من الطلب)');   // 2026-12-19: tasks_verify_required كان بيرفض الإدراج
  const r = D.db.prepare('INSERT INTO intake_requests(source,telegram_message_id,chat_id,sender,text,sent_at,kind,status,task_code,missing,link,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('telegram', msgId, String(b.chat_id || ''), String(b.sender || ''), text, String(b.sent_at || now), String(b.kind || 'طلب'), 'مهمة', code, null, link, now, 'intake');
  D.audit('intake', 'task_create', 'tasks', code, { from: 'telegram', message: msgId });
  send(res, 200, { ok: true, id: Number(r.lastInsertRowid), status: 'مهمة', task_code: code, link });
  return true;
}
module.exports = { route };
