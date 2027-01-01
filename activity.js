'use strict';
// النشاطات والتذكيرات على الفرص (العملاء المحتملين) والمهام: كل نشاط له نوع وملاحظة، واختياري موعد تذكير بالساعة.
// في الموعد بيوصل إشعار (الجرس + الموبايل) للي اختاره: أنا، أو المسؤول (موظف السيلز على الفرصة / المكلّف بالمهمة).
//   GET    /api/activities?e=leads&code=LD-001  → نشاطات السجل (الأحدث أولاً)
//   POST   /api/activities  { e, code, kind, note, remind_at, to: 'me'|'owner' }
//   PUT    /api/activities/:id  { done }        → تم / رجّعه مفتوح
//   DELETE /api/activities/:id                  → من سجّله أو المدير فقط
//   GET    /api/activities/mine                 → تذكيراتي الجاية
const D = require('./db'); const M = require('./meta');
const ENT = { leads: { title: 'فرصة', owner: 'sales_emp', url: (c) => '/staff/#/leads/' + encodeURIComponent(c), name: (r) => r.name }, tasks: { title: 'مهمة', owner: 'assignee', url: (c) => '/staff/#/tasks/' + encodeURIComponent(c), name: (r) => r.title } };
const KINDS = ['مكالمة', 'اجتماع', 'زيارة', 'متابعة', 'إرسال عرض سعر', 'ملاحظة'];
const MGR = ['admin', 'executive'];
const clean = (s, n) => String(s == null ? '' : s).replace(/\s+$/g, '').slice(0, n);
const canSee = (u, e) => { const ent = M.entities[e]; return !!ent && (ent.read || []).includes(u.role); };
const userOfEmp = (emp) => { if (!emp) return null; const r = D.db.prepare('SELECT id FROM users WHERE employee=? AND active=1').get(emp); return r ? r.id : null; };
function list(e, code) {
  return D.db.prepare('SELECT a.*, u.name AS to_name FROM activities a LEFT JOIN users u ON u.id=a.remind_to WHERE a.ref_e=? AND a.ref_code=? ORDER BY a.id DESC LIMIT 200').all(e, code);
}
// كل دقيقة: التذكيرات التي حان موعدها ولم تُرسل
const _tickLog = (() => { let done = false; return (n) => { if (done) return; done = true; try { require('fs').appendFileSync(require('path').join(require('./db').DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' TICK ' + n + '\n'); } catch (e) {} }; })();
function tick() { _tickLog('activity');
  let due = []; try { due = D.db.prepare("SELECT * FROM activities WHERE remind_at IS NOT NULL AND remind_at<=? AND notified_at IS NULL AND done=0 AND remind_to IS NOT NULL LIMIT 200").all(new Date().toISOString()); } catch { return; }
  if (!due.length) return; const N = require('./notify');
  for (const a of due) {
    const E = ENT[a.ref_e]; let row = null; try { row = D.getRow(a.ref_e, a.ref_code); } catch {}
    const what = row && E ? E.name(row) : a.ref_code;
    N.safe(() => N.notify([a.remind_to], { title: `تذكير: ${a.kind}`, body: `${E ? E.title + ' ' : ''}${a.ref_code}${what ? ' · ' + what : ''}${a.note ? ' — ' + a.note : ''}`, url: E ? E.url(a.ref_code) : '/staff/', tag: 'act-' + a.id, type: 'tasks', kind: 'activity_reminder' }));
    D.db.prepare('UPDATE activities SET notified_at=? WHERE id=?').run(new Date().toISOString(), a.id);
  }
}
let timer = null; function start() { if (timer) return; timer = setInterval(tick, 60 * 1000); timer.unref && timer.unref(); setTimeout(tick, 5000).unref?.(); }
// التعليقات: أكثر من تعليق على أي سجل (فرصة، عميل، نقلة، مهمة…)، كل تعليق باسم من كتبه ووقته
//   GET /api/comments?e=leads&code=LD-001 · POST /api/comments { e, code, body } · DELETE /api/comments/:id (الذي كتبه أو المدير)
async function comments({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (method === 'GET' && !p[1]) { const e = url.searchParams.get('e'), code = url.searchParams.get('code'); if (!M.entities[e] || !code) throw bad('بيانات ناقصة'); if (!canSee(u, e)) throw forbid(); if (!D.getRow(e, code)) throw nf();
    return send(res, 200, D.db.prepare('SELECT * FROM comments WHERE ref_e=? AND ref_code=? ORDER BY id LIMIT 500').all(e, code)), true; }
  if (method === 'POST' && !p[1]) { const b = await readBody(req); const e = b.e, code = String(b.code || ''); if (!M.entities[e]) throw bad('نوع السجل غير مدعوم'); if (!canSee(u, e)) throw forbid(); if (!D.getRow(e, code)) throw nf();
    const body = clean(b.body, 4000).trim(); if (!body) throw bad('اكتب التعليق');
    const r = D.db.prepare('INSERT INTO comments(ref_e,ref_code,body,created_at,created_by_id,created_by) VALUES(?,?,?,?,?,?)').run(e, code, body, new Date().toISOString(), u.id, u.name || u.username);
    return send(res, 200, { ok: true, id: Number(r.lastInsertRowid) }), true; }
  if (method === 'DELETE' && /^\d+$/.test(p[1] || '')) { const c = D.db.prepare('SELECT * FROM comments WHERE id=?').get(+p[1]); if (!c) throw nf(); if (!canSee(u, c.ref_e)) throw forbid();
    if (c.created_by_id !== u.id && !MGR.includes(u.role)) throw forbid('كاتب التعليق أو المدير وحده يستطيع حذفه'); D.db.prepare('DELETE FROM comments WHERE id=?').run(c.id); return send(res, 200, { ok: true }), true; }
  throw nf();
}
async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] === 'comments') return comments({ req, res, url, p, method, u, send, readBody, bad, forbid, nf });
  if (p[0] !== 'activities') return false;
  if (method === 'GET' && p[1] === 'mine') {   // تذكيراتي + بنود المطلوب مني (مصدرها mytodo.json، للقراءة بس في التطبيق)
    const base = D.db.prepare("SELECT * FROM activities WHERE remind_to=? AND done=0 AND remind_at IS NOT NULL ORDER BY remind_at LIMIT 100").all(u.id);
    let mt = []; try { mt = require('./mytodo').appRows(u); } catch (e) { mt = []; }
    return send(res, 200, base.concat(mt)), true;
  }
  if (method === 'GET' && !p[1]) { const e = url.searchParams.get('e'), code = url.searchParams.get('code'); if (!ENT[e] || !code) throw bad('بيانات ناقصة'); if (!canSee(u, e)) throw forbid(); if (!D.getRow(e, code)) throw nf(); return send(res, 200, { kinds: KINDS, rows: list(e, code), owner: userOfEmp((D.getRow(e, code) || {})[ENT[e].owner]) }), true; }
  if (method === 'POST' && !p[1]) {
    const b = await readBody(req); const e = b.e, code = String(b.code || ''); if (!ENT[e]) throw bad('نوع السجل غير مدعوم'); if (!canSee(u, e)) throw forbid(); const row = D.getRow(e, code); if (!row) throw nf();
    const kind = KINDS.includes(b.kind) ? b.kind : 'متابعة'; const note = clean(b.note, 1000).trim();
    let at = null; if (b.remind_at) { const d = new Date(b.remind_at); if (isNaN(d)) throw bad('موعد التذكير غير صحيح'); if (d.getTime() < Date.now() - 60000) throw bad('موعد التذكير يجب أن يكون في المستقبل'); at = d.toISOString(); }
    if (!note && !at) throw bad('اكتب ملاحظة أو حدد موعد تذكير');
    let to = null; if (at) { to = b.to === 'owner' ? userOfEmp(row[ENT[e].owner]) : u.id; if (!to) throw bad('المسؤول مالوش حساب مستخدم مربوط، اختار (أنا)'); }
    const r = D.db.prepare('INSERT INTO activities(ref_e,ref_code,kind,note,remind_at,remind_to,done,created_at,created_by_id,created_by) VALUES(?,?,?,?,?,?,0,?,?,?)').run(e, code, kind, note, at, to, new Date().toISOString(), u.id, u.name || u.username);
    D.bump(); return send(res, 200, { ok: true, id: Number(r.lastInsertRowid) }), true;
  }
  if ((method === 'PUT' || method === 'DELETE') && /^\d+$/.test(p[1] || '')) {
    const a = D.db.prepare('SELECT * FROM activities WHERE id=?').get(+p[1]); if (!a) throw nf(); if (!canSee(u, a.ref_e)) throw forbid();
    if (method === 'DELETE') { if (a.created_by_id !== u.id && !MGR.includes(u.role)) throw forbid('من سجّل النشاط أو المدير وحده يمكنه حذفه'); D.db.prepare('DELETE FROM activities WHERE id=?').run(a.id); D.bump(); return send(res, 200, { ok: true }), true; }
    const b = await readBody(req); D.db.prepare('UPDATE activities SET done=?, done_at=?, done_by=? WHERE id=?').run(b.done ? 1 : 0, b.done ? new Date().toISOString() : null, b.done ? (u.name || u.username) : null, a.id); D.bump(); return send(res, 200, { ok: true }), true;
  }
  throw nf();
}
module.exports = { route, start, tick, KINDS };
