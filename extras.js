'use strict';
// مسارات المرحلة 1: المرفقات، التنبيهات، إجراءات المهام والمصروفات، صفحة الطرف الكاملة، التحقق بخطوتين.
// تُستدعى من server.js قبل المسارات العامة. route() ترجع true لو المسار اتعالج هنا.
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const T = require('./totp'); const NT = require('./notify');

const FILES_DIR = path.join(D.DATA_DIR, 'files');
const MAX_FILE = 8 * 1024 * 1024;
const TYPES = {
  '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
};
const INLINE = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.gif']);
// توقيع بداية الملف لازم يطابق الامتداد (يمنع رفع ملف متنكر في امتداد آخر)
const MAGIC = {
  '.pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-', '.png': (b) => b.subarray(0, 4).toString('hex') === '89504e47',
  '.jpg': (b) => b[0] === 0xff && b[1] === 0xd8, '.jpeg': (b) => b[0] === 0xff && b[1] === 0xd8, '.gif': (b) => b.subarray(0, 4).toString('latin1') === 'GIF8',
  '.webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  '.docx': (b) => b[0] === 0x50 && b[1] === 0x4b, '.xlsx': (b) => b[0] === 0x50 && b[1] === 0x4b,
  '.doc': (b) => b.subarray(0, 4).toString('hex') === 'd0cf11e0', '.xls': (b) => b.subarray(0, 4).toString('hex') === 'd0cf11e0',
  '.txt': (b) => !b.subarray(0, 4096).includes(0), '.csv': (b) => !b.subarray(0, 4096).includes(0),
};

// حفظ ملف مرفوع بعد التحقق من نوعه وحجمه وتوقيعه. only: قائمة امتدادات مسموحة (اختياري).
function storeUpload(rawName, data, bad, only) {
  const name = path.basename(String(rawName || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).slice(0, 150); const ext = path.extname(name).toLowerCase();
  if (!name || !TYPES[ext] || (only && !only.includes(ext))) throw bad(only ? 'نوع الملف غير مسموح. المسموح: صورة (JPG / PNG) أو PDF' : 'نوع الملف غير مسموح. المسموح: PDF، صور (JPG / PNG / WEBP / GIF)، Word، Excel، نص');
  const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64'); if (!buf.length) throw bad('الملف فارغ'); if (buf.length > MAX_FILE) throw bad('حجم الملف أكبر من 8 ميجا');
  if (!MAGIC[ext](buf)) throw bad('محتوى الملف لا يطابق امتداده');
  const stored = crypto.randomBytes(16).toString('hex') + ext; fs.mkdirSync(FILES_DIR, { recursive: true }); fs.writeFileSync(path.join(FILES_DIR, stored), buf, { mode: 0o600 });
  return { name, ext, mime: TYPES[ext], size: buf.length, stored };
}
function sendStored(res, url, stored, name, nf) {
  const full = path.join(FILES_DIR, path.basename(String(stored || ''))); if (!stored || !fs.existsSync(full)) throw nf('الملف غير موجود على الخادم');
  const ext = path.extname(name).toLowerCase(); const dl = url.searchParams.get('dl') === '1' || !INLINE.has(ext);
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `${dl ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'" });
  fs.createReadStream(full).pipe(res);
}
function removeStored(stored) { try { if (stored) fs.unlinkSync(path.join(FILES_DIR, path.basename(stored))); } catch {} }

// مميزات مبنية ومؤجَّلة التشغيل (تُفعَّل لاحقاً بمتغير بيئة بعد بناء واجهتها)
const FEATURES = { alerts: process.env.FEATURE_ALERTS === '1', twofa: process.env.FEATURE_2FA !== '0' };   // مفعّل افتراضيًا (الموظفين إجباري بعد مهلة 7 أيام)

// رقم واتساب بصيغة دولية بدون + (الأرقام المصرية المحلية 01xxxxxxxxx تتحول إلى 201xxxxxxxxx). يرجع '' لو فارغ و null لو غير صالح.
function waNumber(v) { const raw = String(v || '').trim(); if (!raw) return ''; let d = raw.replace(/[^\d]/g, ''); if (!d) return null; if (d.startsWith('00')) d = d.slice(2); if (/^01\d{9}$/.test(d)) d = '2' + d; return /^\d{10,15}$/.test(d) ? d : null; }

const isMgr = (u) => M.MANAGERS.includes(u.role);
const isFin = (u) => M.FINANCE.includes(u.role) || u.role === 'reviewer';   // reviewer: قراءة فقط
// من يرى السجل؟ (المهام: المكلّف ومن كلّف والإدارة. المصروفات: صاحب الطلب والمالية.)
function canSeeRow(e, row, u) {
  if (!require('./scope').seeRow(e, row, u)) return false;   // فصل الأقسام + الموظف يشوف شغله بس
  if (e === 'tasks') return isMgr(u) || row.created_by === u.username || (!!u.employee && row.assignee === u.employee);
  if (e === 'expenses') return isFin(u) || row.created_by === u.username;
  if (e === 'custody') return isFin(u) || row.created_by === u.username;   // الأوبريشن يشوف العُهد اللي سجّلها هو فقط
  if (e === 'interactions') return !(u.role === 'accountant' && row.lead);
  return true;
}
function rowOf(e, code) { return K.computeAll().R[e].find(r => r.code === code) || null; }

// ---------- قواعد المهام والمصروفات عند الإنشاء والتعديل (تُستدعى من prepare في server.js) ----------
function rules(e, out, full, existing, u, bad, forbid) {
  if (e === 'tasks') {
    if (existing) {
      if (!(isMgr(u) || existing.created_by === u.username)) throw forbid('تعديل المهمة لمن كلّف بها أو للإدارة');
      if (['مكتملة', 'ملغاة'].includes(existing.status)) throw bad('لا يمكن تعديل مهمة مكتملة أو ملغاة');
    } else { out.status = 'جديدة'; out.requested_by = u.name || u.username; }
    // p57: مفيش شغل من غير بند — على المخرجات بس. وظيفة الدور ملهاش بند
    { const kd = out.kind !== undefined ? out.kind : (existing ? existing.kind : 'مخرج');
      const pi = out.plan_item !== undefined ? out.plan_item : (existing ? existing.plan_item : '');
      if (kd === 'مخرج' && !String(pi || '').trim() && (!existing || (out.kind === 'مخرج' && String(existing.kind || '') !== 'مخرج'))) throw bad('المخرج لازم يكون له بند في الخطة. اربطه ببند، أو اختار «وظيفة دور» لو دي وظيفة متكررة.'); }
    // p57b: مفيش اعتماد من غير إثبات — أي انتقال لـ«بانتظار الاعتماد» لازم معاه دليل
    { const st = out.status !== undefined ? out.status : (existing ? existing.status : 'جديدة');
      const pf = String((out.proof_url !== undefined ? out.proof_url : (existing ? existing.proof_url : '')) || '').trim();
      const entering = st === 'بانتظار الاعتماد' && (!existing || String(existing.status || '') !== 'بانتظار الاعتماد');
      if (entering && !pf) throw bad('مفيش اعتماد من غير إثبات: ارفق الإثبات (رابط لقطة أو ملف أو رقم مرجع) في خانة «الإثبات» الأول، وبعدها ابعت المهمة للاعتماد.');
      if (entering && pf.length < 4) throw bad('الإثبات قصير أوي — اكتب رابط أو مرجع واضح (٤ حروف على الأقل).');
      if (entering) out.proof_at = out.proof_at || new Date().toISOString(); }
  }
  if (e === 'expenses') {
    if (!(+full.amount > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
    if (existing) {
      if (!(isFin(u) || existing.created_by === u.username)) throw forbid('تعديل المصروف لصاحب الطلب أو للمالية');
      if (existing.status !== 'بانتظار الاعتماد') throw bad('لا يمكن تعديل مصروف بعد اعتماده أو رفضه');
      // قرار المصروف (اعتماد / رفض) من زرار الاعتماد بس — مش من حفظ التعديلات (PH-10-F09)
      if (['status', 'decided_by', 'decided_at', 'decision_note'].some(k => k in out && (out[k] ?? '') !== (existing[k] ?? ''))) throw bad('اعتماد المصروف أو رفضه من زرار (اعتماد المصروف) / (رفض) فقط، مش من حفظ التعديلات');
    } else { out.status = 'بانتظار الاعتماد'; out.requested_by = u.name || u.username; out.decided_by = out.decided_at = out.decision_note = null; }
  }
}

function removeAttachmentsFor(e, code) {
  for (const a of D.db.prepare('SELECT id, stored FROM attachments WHERE entity=? AND ref_code=?').all(e, code)) { try { fs.unlinkSync(path.join(FILES_DIR, a.stored)); } catch {} D.db.prepare('DELETE FROM attachments WHERE id=?').run(a.id); }
}

// ---------- التحقق بخطوتين ----------
// يُستدعى عند تسجيل الدخول بعد التأكد من كلمة المرور. يرجع true لو الكود صحيح (كود التطبيق أو كود استرجاع يُستهلك).
function check2fa(userRow, code) {
  const step = T.verify(userRow.totp_secret, code, userRow.totp_last);
  if (step !== null) { D.db.prepare('UPDATE users SET totp_last=? WHERE id=?').run(step, userRow.id); return true; }
  const rec = JSON.parse(userRow.totp_recovery || '[]'); const h = T.hashCode(code); const i = rec.indexOf(h);
  if (String(code || '').replace(/[\s-]/g, '').length === 10 && i >= 0) { rec.splice(i, 1); D.db.prepare('UPDATE users SET totp_recovery=? WHERE id=?').run(JSON.stringify(rec), userRow.id); D.audit(userRow.username, '2fa_recovery_used', 'users', userRow.username); return true; }
  return false;
}

// كل ما يخص طرفاً واحداً حسب صلاحيات المستخدم (تستخدمها صفحة الطرف والمساعد)
function partyOverview(pcode, u, visibleRow, canSeeFin) {
  const c = K.computeAll(); const pa = c.maps.par.get(pcode); if (!pa || !canSeeRow('parties', pa, u)) return null; const fin = canSeeFin(u); const R = c.R; const code = pa.code;
  const can = (e) => M.entities[e].read.includes(u.role); const vis = (e, rows) => can(e) ? rows.filter(r => canSeeRow(e, r, u)).map(r => visibleRow(e, r, u)) : [];
  const ops = !can('operations') ? [] : R.operations.filter(o => (o.client === code || o.supplier === code || o._o1 === code || o._o2 === code || o.broker === code) && canSeeRow('operations', o, u)).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
  return { party: visibleRow('parties', pa, u), is_client: pa.type.startsWith('عميل'), last_op: pa.last_op,
    health: fin && pa._health ? { score: pa.health, label: pa.health_label, factors: pa._health } : null,
    rating: require('./rating').viewOf(pa, fin),
    offers: vis('offers', R.offers.filter(o => o.client === code).sort((a, b) => (b.date || '').localeCompare(a.date || ''))).slice(0, 50),
    operations: vis('operations', ops).slice(0, 100), ops_total: ops.length, ops_active: ops.filter(o => ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status)).length,
    trucks: vis('trucks', R.trucks.filter(t => t.supplier === code || t.owner1 === code || t.owner2 === code)), drivers: vis('drivers', R.drivers.filter(d => (c.maps.supDrivers.get(code) || new Set()).has(d.code))),
    interactions: can('interactions') ? vis('interactions', R.interactions.filter(i => i.party === code).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id)).slice(0, 30) : null,
    tasks: vis('tasks', R.tasks.filter(t => t.related === code)).slice(0, 30),
    statement: (M.FINANCE.includes(u.role) || u.role === 'sales') ? K.statement(code).lines.slice(-12) : null,
    attachments: D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='parties' AND ref_code=?").get(code).c };
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, HttpErr, bad, forbid, nf, visibleRow, canSeeFin, dropMeta } = ctx;

  // ---- التنبيهات ----
  if (p[0] === 'alerts' && FEATURES.alerts) {
    if (method === 'GET') return send(res, 200, K.alerts(u, require('./scope').top(u) ? null : require('./scope').scopedR(u))), true;
    if (method === 'POST' && p[1] === 'seen') {
      const b = await readBody(req); const keys = b.all ? K.alerts(u, require('./scope').top(u) ? null : require('./scope').scopedR(u)).items.map(a => a.key) : (Array.isArray(b.keys) ? b.keys.map(String).slice(0, 500) : []);
      const ins = D.db.prepare('INSERT OR IGNORE INTO alert_seen(user_id,key,seen_at) VALUES(?,?,?)'); for (const k of keys) ins.run(u.id, k, D.now());
      if (b.unsee) D.db.prepare('DELETE FROM alert_seen WHERE user_id=? AND key=?').run(u.id, String(b.unsee));
      return send(res, 200, { ok: true, unseen: K.alerts(u, require('./scope').top(u) ? null : require('./scope').scopedR(u)).unseen }), true;
    }
    throw nf();
  }

  // ---- المرفقات ----
  if (p[0] === 'attachments') {
    const access = (entity, code) => {
      if (!M.ATTACH_ENTITIES.includes(entity)) throw bad('نوع السجل لا يقبل مرفقات'); const def = M.entities[entity]; if (!def.read.includes(u.role)) throw forbid();
      const row = rowOf(entity, code); if (!row || !canSeeRow(entity, row, u)) throw nf('السجل غير موجود'); return { def, row };
    };
    // المرفقات اللي فيها أرقام (فاتورة / إيصال / عقد) يراها من يرى الماليات فقط، ومن رفعها
    const seeAtt = (a) => canSeeFin(u) || !M.FIN_ATTACH_KINDS.includes(a.kind) || a.created_by === u.username;
    if (method === 'GET' && !p[1]) {
      const entity = url.searchParams.get('entity'), code = url.searchParams.get('code'); access(entity, code);
      const rows = D.db.prepare('SELECT id,kind,name,mime,size,note,created_at,created_by FROM attachments WHERE entity=? AND ref_code=? ORDER BY id DESC').all(entity, code);
      return send(res, 200, rows.filter(seeAtt).map(r => Object.assign(r, { inline: INLINE.has(path.extname(r.name).toLowerCase()), can_delete: isMgr(u) || r.created_by === u.username }))), true;
    }
    if (method === 'GET' && p[1] && p[2] === 'file') {
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(+p[1]); if (!a) throw nf(); access(a.entity, a.ref_code); if (!seeAtt(a)) throw nf();
      const full = path.join(FILES_DIR, a.stored); if (!fs.existsSync(full)) throw nf('الملف غير موجود على الخادم');
      const ext = path.extname(a.name).toLowerCase(); const dl = url.searchParams.get('dl') === '1' || !INLINE.has(ext);
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `${dl ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(a.name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'" });
      fs.createReadStream(full).pipe(res); return true;
    }
    if (method === 'POST' && !p[1]) {
      const b = await readBody(req, 12e6); const { def, row } = access(String(b.entity || ''), String(b.code || ''));
      if (!(def.update.includes(u.role) || def.create.includes(u.role))) throw forbid('لا تملك صلاحية إضافة مرفقات لهذا السجل');
      const name = path.basename(String(b.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).slice(0, 150); const ext = path.extname(name).toLowerCase();
      if (!name || !TYPES[ext]) throw bad('نوع الملف غير مسموح. المسموح: PDF، صور (JPG / PNG / WEBP / GIF)، Word، Excel، نص');
      const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64'); if (!buf.length) throw bad('الملف فارغ'); if (buf.length > MAX_FILE) throw bad('حجم الملف أكبر من 8 ميجا');
      if (!MAGIC[ext](buf)) throw bad('محتوى الملف لا يطابق امتداده');
      const kind = M.FIXED.attach_kinds.includes(b.kind) ? b.kind : 'أخرى'; const stored = crypto.randomBytes(16).toString('hex') + ext;
      fs.mkdirSync(FILES_DIR, { recursive: true }); fs.writeFileSync(path.join(FILES_DIR, stored), buf, { mode: 0o600 });
      const id = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run(b.entity, row.code, kind, name, TYPES[ext], buf.length, stored, String(b.note || '').slice(0, 300) || null, D.now(), u.username).lastInsertRowid;
      D.audit(u.username, 'attach', b.entity, row.code, { name, kind, size: buf.length }); D.bump(); return send(res, 200, { id: Number(id) }), true;
    }
    if (method === 'DELETE' && p[1]) {
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(+p[1]); if (!a) throw nf(); const { row } = access(a.entity, a.ref_code); if (!seeAtt(a)) throw nf();
      if (!(isMgr(u) || a.created_by === u.username)) throw forbid('حذف المرفق لمن رفعه أو للإدارة');
      if (a.entity === 'operations' && a.kind === K.POD_KIND && row._settled) throw bad('النقلة معتمدة للصرف للمورد، وإثبات التسليم لا يُحذف');
      try { fs.unlinkSync(path.join(FILES_DIR, a.stored)); } catch {} D.db.prepare('DELETE FROM attachments WHERE id=?').run(a.id);
      D.audit(u.username, 'detach', a.entity, a.ref_code, { name: a.name, kind: a.kind }); D.bump(); return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }

  // ---- إجراءات المهام ----
  if (p[0] === 'tasks' && p[1] && p[2] && method === 'POST') {
    const t = rowOf('tasks', p[1]); if (!t || !canSeeRow('tasks', t, u)) throw nf(); const b = await readBody(req); const note = String(b.note || '').trim().slice(0, 500);
    const mine = !!u.employee && t.assignee === u.employee, owner = t.created_by === u.username, mgr = isMgr(u); const who = u.name || u.username; const today = K.todayISO();
    const set = (patch) => { D.tx(() => D.update('tasks', t.code, patch, u.username)); return send(res, 200, { ok: true, status: patch.status }), true; };
    if (p[2] === 'start') { if (!(mine || mgr)) throw forbid('بدء المهمة للمكلّف بها'); if (t.status !== 'جديدة') throw bad('المهمة ليست جديدة'); NT.taskFlow(t.code, t, 'started', u); return set({ status: 'قيد التنفيذ' }); }
    if (p[2] === 'done') { if (!(mine || mgr)) throw forbid('إنهاء المهمة للمكلّف بها'); if (!['جديدة', 'قيد التنفيذ'].includes(t.status)) throw bad('المهمة ليست قيد التنفيذ');
      if (t.needs_approval === 'نعم' && !String(t.proof_url || '').trim()) throw bad('مفيش اعتماد من غير إثبات: ارفق الإثبات (رابط لقطة أو ملف أو مرجع) في المهمة الأول، وبعدها ابعت للاعتماد.');
      if (t.needs_approval === 'نعم') NT.taskFlow(t.code, t, 'review', u); return set(t.needs_approval === 'نعم' ? { status: 'بانتظار الاعتماد', done_at: today, result: note || t.result || null, proof_at: t.proof_at || new Date().toISOString() } : { status: 'مكتملة', done_at: today, result: note || t.result || null }); }
    if (p[2] === 'approve' || p[2] === 'reject') {
      if (t.status !== 'بانتظار الاعتماد') throw bad('المهمة ليست بانتظار الاعتماد'); if (!(mgr || (owner && !mine))) throw forbid('الاعتماد لمن كلّف بالمهمة أو للإدارة، وليس للمكلّف نفسه');
      if (p[2] === 'reject' && !note) throw bad('اكتب سبب الرفض');
      if (p[2] === 'approve' && !String(t.proof_url || '').trim()) throw bad('المهمة من غير إثبات — مينفعش تتعمد. اطلب من المكلّف يرفق الإثبات الأول.');
      D.audit(u.username, p[2] === 'approve' ? 'task_approve' : 'task_reject', 'tasks', t.code, { assignee: t.assignee || null, proof: String(t.proof_url || '').slice(0, 200) || null, note: note || null });
      NT.taskFlow(t.code, t, p[2] === 'approve' ? 'approved' : 'rejected', u); return set(p[2] === 'approve' ? { status: 'مكتملة', approved_by: who, approved_at: today, approval_note: null } : { status: 'قيد التنفيذ', approved_by: who, approved_at: today, approval_note: 'مرفوض: ' + note, reject_reason: note });
    }
    if (p[2] === 'cancel') { if (!(owner || mgr)) throw forbid('الإلغاء لمن كلّف بالمهمة أو للإدارة'); if (['مكتملة', 'ملغاة'].includes(t.status)) throw bad('المهمة منتهية بالفعل'); NT.taskFlow(t.code, t, 'canceled', u); return set({ status: 'ملغاة', approval_note: note || null }); }
    throw nf();
  }

  // ---- اعتماد / رفض المصروفات ----
  if (p[0] === 'expenses' && p[1] && ['approve', 'reject'].includes(p[2]) && method === 'POST') {
    if (!require('./scope').moneyBoss(u)) throw forbid('اعتماد المصروفات لمدير الحسابات ومدير النظام فقط'); const x = rowOf('expenses', p[1]); if (!x) throw nf(); if (x.status !== 'بانتظار الاعتماد') throw bad('تم البت في هذا المصروف بالفعل');
    if (x.created_by === u.username) throw forbid('لا تعتمد مصروفاً طلبته بنفسك — يعتمده مسؤول مالي تاني (مدير النظام أو مدير الحسابات).');   // فصل الصلاحيات في المصروفات (PH-10-F09): صاحب الطلب ما يعتمدش طلبه مهما كان دوره
    const b = await readBody(req); const note = String(b.note || '').trim().slice(0, 500); if (p[2] === 'reject' && !note) throw bad('اكتب سبب الرفض');
    const PP = require('./payproof'); let pp = { patch: {} }; if (p[2] === 'approve') { pp = PP.proofOf('expenses', x, b.verified === true, u); if (pp.missing) return send(res, 400, { error: pp.msg || PP.MSG, need_proof: true }), true; }
    D.tx(() => { D.update('expenses', x.code, Object.assign({ status: p[2] === 'approve' ? 'معتمد' : 'مرفوض', decided_by: u.name || u.username, decided_at: K.todayISO(), decision_note: note || null }, pp.patch), u.username); D.audit(u.username, p[2] === 'approve' ? 'expense_approve' : 'expense_reject', 'expenses', x.code, { amount: x.amount ?? null, category: x.category || null, payee: x.payee || null, note: note || null }); });
    NT.expenseFlow(x.code, x, p[2] === 'approve' ? 'approved' : 'rejected', u);   // التوسعة: قرار المصروف للطالب
    return send(res, 200, { ok: true }), true;
  }

  // ---- إلغاء مصروف معتمد: لا يُحذف، يُلغى بسبب ويخرج من حساب الربح ----
  if (p[0] === 'expenses' && p[1] && p[2] === 'void' && method === 'POST') {
    if (!require('./scope').moneyBoss(u)) throw forbid('إلغاء المصروفات لمدير الحسابات ومدير النظام فقط'); const x = rowOf('expenses', p[1]); if (!x) throw nf(); if (x.status !== 'معتمد') throw bad('الإلغاء للمصروف المعتمد فقط');
    const b = await readBody(req); const note = String(b.note || b.reason || '').trim().slice(0, 300); if (!note) throw bad('اكتب سبب الإلغاء');
    D.tx(() => { D.update('expenses', x.code, { status: 'ملغى', decided_by: u.name || u.username, decided_at: K.todayISO(), decision_note: 'ملغى: ' + note }, u.username); D.audit(u.username, 'expense_void', 'expenses', x.code, { amount: x.amount ?? null, reason: note }); });
    NT.expenseFlow(x.code, x, 'void', u);   // التوسعة: إلغاء المصروف للطالب
    return send(res, 200, { ok: true }), true;
  }

  // ---- صفحة الطرف الكاملة ----
  if (p[0] === 'party360' && p[1] && method === 'GET') { const out = partyOverview(p[1], u, visibleRow, canSeeFin); if (!out) throw nf('الطرف غير موجود'); return send(res, 200, out), true; }

  // ---- التحقق بخطوتين (إعداد / تفعيل / إيقاف) ----
  if (p[0] === '2fa' && FEATURES.twofa) {
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id); const OTP = require('./otp'); const required = !!D.getSettings().require_2fa || OTP.staffRole(row.role);
    if (method === 'GET') return send(res, 200, { enabled: !!row.totp_enabled, required, grace_until: OTP.graceOf(u.id), recovery_left: JSON.parse(row.totp_recovery || '[]').length }), true;
    const b = await readBody(req);
    if (method === 'POST' && p[1] === 'setup') {
      if (row.totp_enabled) throw bad('التحقق بخطوتين مفعّل بالفعل'); const secret = T.newSecret();
      D.db.prepare('UPDATE users SET totp_secret=?, totp_enabled=0, totp_last=NULL WHERE id=?').run(secret, u.id);
      return send(res, 200, { secret, uri: T.uri(secret, row.username, D.getSettings().company_name || 'Operations') }), true;
    }
    if (method === 'POST' && p[1] === 'enable') {
      if (row.totp_enabled) throw bad('مفعّل بالفعل'); if (!row.totp_secret) throw bad('ابدأ الإعداد أولاً'); const step = T.verify(row.totp_secret, b.code, null); if (step === null) throw bad('الكود غير صحيح. تأكد من الوقت في موبايلك وجرّب الكود الحالي.');
      const rc = T.newRecovery(); D.db.prepare('UPDATE users SET totp_enabled=1, totp_last=?, totp_recovery=? WHERE id=?').run(step, JSON.stringify(rc.hashes), u.id);
      D.audit(u.username, '2fa_enable', 'users', u.username); if (dropMeta) dropMeta(u.id); return send(res, 200, { ok: true, recovery: rc.codes }), true;
    }
    if (method === 'POST' && p[1] === 'disable') {
      if (!row.totp_enabled) throw bad('غير مفعّل'); if (required) throw bad('التحقق بخطوتين إلزامي لكل المستخدمين ولا يمكن إيقافه');
      if (!D.checkPw(String(b.password || ''), row.salt, row.hash)) throw bad('كلمة المرور غير صحيحة'); if (!check2fa(row, b.code)) throw bad('كود التحقق غير صحيح');
      D.db.prepare('UPDATE users SET totp_enabled=0, totp_secret=NULL, totp_recovery=NULL, totp_last=NULL WHERE id=?').run(u.id); D.audit(u.username, '2fa_disable', 'users', u.username); if (dropMeta) dropMeta(u.id); return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }

  // ---- شاشة إدارة التحقق بخطوتين للمالك بس (بقية الأدوار بتاخد 403) ----
  if (p[0] === 'owner-2fa') {
    const BX = require('./backupx');
    if (!BX.isOwner(u)) throw forbid('شاشة إدارة التحقق بخطوتين لحساب المالك بس');
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id); const OTP = require('./otp');
    const recLeft = () => { try { return JSON.parse(row.totp_recovery || '[]').length; } catch { return 0; } };
    if (method === 'GET') return send(res, 200, { username: row.username, enabled: !!row.totp_enabled, required: !!D.getSettings().require_2fa, grace_until: OTP.graceOf(u.id), enforced: OTP.enforced(u.id), recovery_left: recLeft(), last_used: row.totp_last || null, deadline: OTP.TWOFA_DEADLINE ? OTP.TWOFA_DEADLINE() : null }), true;
    const b = await readBody(req);
    if (method === 'POST' && p[1] === 'setup') {
      if (row.totp_enabled) throw bad('التحقق بخطوتين مفعّل بالفعل. لو عايز مفتاح جديد، اقفله الأول.');
      const secret = T.newSecret();
      D.db.prepare('UPDATE users SET totp_secret=?, totp_enabled=0, totp_last=NULL WHERE id=?').run(secret, u.id);
      return send(res, 200, { secret, uri: T.uri(secret, row.username, D.getSettings().company_name || 'Operations') }), true;
    }
    if (method === 'POST' && p[1] === 'enable') {
      if (row.totp_enabled) throw bad('مفعّل بالفعل'); if (!row.totp_secret) throw bad('ابدأ الإعداد الأول: اضغط «إعداد مفتاح جديد»');
      const step = T.verify(row.totp_secret, b.code, null); if (step === null) throw bad('الكود غير صحيح. تأكد من الوقت في موبايلك وجرّب الكود الحالي.');
      const rc = T.newRecovery(); D.db.prepare('UPDATE users SET totp_enabled=1, totp_last=?, totp_recovery=? WHERE id=?').run(step, JSON.stringify(rc.hashes), u.id);
      D.audit(u.username, '2fa_enable', 'users', u.username, { via: 'owner_screen' }); if (dropMeta) dropMeta(u.id);
      return send(res, 200, { ok: true, recovery: rc.codes }), true;
    }
    if (method === 'POST' && p[1] === 'recovery') {   // تجديد أكواد الطوارئ: لازم كود حالي من التطبيق
      if (!row.totp_enabled) throw bad('التحقق بخطوتين مش مفعّل');
      if (!check2fa(row, b.code)) throw bad('كود التحقق غير صحيح');
      const rc = T.newRecovery(); D.db.prepare('UPDATE users SET totp_recovery=? WHERE id=?').run(JSON.stringify(rc.hashes), u.id);
      D.audit(u.username, '2fa_recovery_regen', 'users', u.username, { via: 'owner_screen' });
      return send(res, 200, { ok: true, recovery: rc.codes }), true;
    }
    if (method === 'POST' && p[1] === 'disable') {   // الإيقاف: كلمة السر أو كود حالي
      if (!row.totp_enabled) throw bad('التحقق بخطوتين مش مفعّل');
      const okPw = !!(b.password && D.checkPw(String(b.password), row.salt, row.hash)); const okCode = !!(b.code && check2fa(row, b.code));
      if (!okPw && !okCode) throw bad('اكتب كلمة السر أو كود التحقق الحالي');
      D.db.prepare('UPDATE users SET totp_enabled=0, totp_secret=NULL, totp_recovery=NULL, totp_last=NULL WHERE id=?').run(u.id);
      D.db.prepare('DELETE FROM trusted_devices WHERE user_id=?').run(u.id);
      D.audit(u.username, '2fa_disable', 'users', u.username, { via: 'owner_screen', by: okPw ? 'password' : 'code' }); if (dropMeta) dropMeta(u.id);
      return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }
  return false;
}

module.exports = { storeUpload, sendStored, removeStored, route, rules, canSeeRow, partyOverview, check2fa, removeAttachmentsFor, waNumber, isMgr, isFin, FEATURES, FILES_DIR };
