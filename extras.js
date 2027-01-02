'use strict';
// مسارات المرحلة 1: المرفقات، التنبيهات، إجراءات المهام والمصروفات، صفحة الطرف الكاملة، التحقق بخطوتين.
// تُستدعى من server.js قبل المسارات العامة. route() ترجع true لو المسار اتعالج هنا.
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const os = require('node:os'); const DR = require('./docrender');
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
  if (!name || !TYPES[ext] || (only && !only.includes(ext))) { const e = bad(only ? 'نوع الملف غير مسموح. المسموح: صورة (JPG / PNG) أو PDF' : 'نوع الملف غير مسموح. المسموح: PDF، صور (JPG / PNG / WEBP / GIF)، Word، Excel، نص'); e.code = 'FILE_TYPE_NOT_ALLOWED'; throw e; }
  const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64'); if (!buf.length) { const e = bad('الملف فارغ'); e.code = 'FILE_EMPTY'; throw e; } if (buf.length > MAX_FILE) { const e = bad('حجم الملف أكبر من ٨ ميجابايت'); e.code = 'FILE_TOO_LARGE'; throw e; }
  if (!MAGIC[ext](buf)) { const e = bad('محتوى الملف لا يطابق امتداده'); e.code = 'FILE_TYPE_MISMATCH'; throw e; }
  const stored = crypto.randomBytes(16).toString('hex') + ext; fs.mkdirSync(FILES_DIR, { recursive: true }); fs.writeFileSync(path.join(FILES_DIR, stored), buf, { mode: 0o600 });
  return { name, ext, mime: TYPES[ext], size: buf.length, stored };
}
function sendStored(res, url, stored, name, nf) {
  const full = path.join(FILES_DIR, path.basename(String(stored || ''))); if (!stored || !fs.existsSync(full)) throw nf('الملف غير موجود على الخادم');
  const ext = path.extname(name).toLowerCase(); const dl = url.searchParams.get('dl') === '1' || !INLINE.has(ext);
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `${dl ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'" });
  fs.createReadStream(full).pipe(res);
}
function removeStored(stored) { try { if (stored) require('./actionlog').purgeFileSafe(path.join(FILES_DIR, path.basename(stored)), 'حذف مرفق', { by: 'system', role: 'system' }); } catch {} }

// مميزات مبنية ومؤجَّلة التشغيل (تُفعَّل لاحقاً بمتغير بيئة بعد بناء واجهتها)
const IS_TEST_ENV = () => String(process.env.NODE_ENV || '').toLowerCase() !== 'production'
  && /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));   // 2026-12-09: بيئة الاختبار بس
const paused2fa = () => { try { return !!require('./twofa').policy().paused; } catch (err) { return false; } };   // 2026-12-17 (بند 478): من سياسة twofa بدل قراءة مكررة
const FEATURES = { alerts: process.env.FEATURE_ALERTS === '1', get twofa() { return process.env.FEATURE_2FA !== '0' && !paused2fa(); } };   // مفعّل افتراضيًا (الموظفين إجباري بعد مهلة 7 أيام)

// رقم واتساب بصيغة دولية بدون + (الأرقام المصرية المحلية 01xxxxxxxxx تتحول إلى 201xxxxxxxxx). يرجع '' لو فارغ و null لو غير صالح.
function waNumber(v) { const raw = String(v || '').trim(); if (!raw) return ''; let d = raw.replace(/[^\d]/g, ''); if (!d) return null; if (d.startsWith('00')) d = d.slice(2); if (/^01\d{9}$/.test(d)) d = '2' + d; return /^\d{10,15}$/.test(d) ? d : null; }

const isMgr = (u) => M.MANAGERS.includes(u.role);
const DEPT_ROLES = { 'العمليات': ['operations'], 'الحسابات': ['accountant', 'fin_mgr'], 'الأدمن': ['admin'] };   // دور المهمة المولّدة → أدوار المستخدمين التي تظهر لهم (قرار Main 2026-12-08)
const isFin = (u) => M.FINANCE.includes(u.role);   // reviewer: قراءة فقط
// من يرى السجل؟ (المهام: المكلّف ومن كلّف والإدارة. المصروفات: صاحب الطلب والمالية.)
const CLIENT_TYPES = ['عميل مباشر','عميل باطن'];
let _cc = { at: 0, set: null };
function clientCodes() {   // كودات العملاء — كاش دقيقة واحدة للفلترة على كل صف
  if (_cc.set && Date.now() - _cc.at < 60000) return _cc.set;
  const out = new Set();
  try { const par = K.computeAll().maps.par; for (const p of par.values()) if (CLIENT_TYPES.includes(String(p.type || ''))) out.add(p.code); } catch (e) {}
  _cc = { at: Date.now(), set: out }; return out;
}
function canSeeRow(e, row, u) {
  if (!require('./scope').seeRow(e, row, u)) return false;   // فصل الأقسام + الموظف يشوف شغله بس
  if (e === 'tasks') {   // 2026-12-08 (قرار Main): المهمة المولّدة تبان لقسمها، بشرط إن الموظف شايف كيان المصدر
    if (isMgr(u) || row.created_by === u.username || (!!u.employee && row.assignee === u.employee)) return true;
    if (!row.auto_key) return false;   // التوسيع للمهام المولّدة بس
    const dept = DEPT_ROLES[String(row.assignee || '').trim()]; if (!dept || !dept.includes(u.role)) return false;
    const rel = String(row.related || ''); const i = rel.indexOf('/'); const ent = i > 0 ? rel.slice(0, i) : ''; const code = i > 0 ? rel.slice(i + 1) : '';
    if (!ent || !code) return true;   //     لا مصدر محدد: الدور كافٍ
    const def = M.entities[ent]; if (!def) return true;
    if (!(def.read || []).includes(u.role)) return false;   //     ممنوع أن يرى الكيان أصلًا → المهمة أيضًا
    let src = null; try { src = D.getRow(ent, code); } catch (err) { return false; }   // ٢٢ ديسمبر ٢٠٢٦: كان true — مهمة تظهر لحد مش من حقه يشوفها أسوأ من مهمة متظهرش لحد من حقه
    return src ? canSeeRow(ent, src, u) : true;   // نفس قاعدة رؤية المصدر
  }
  if (e === 'expenses') return isFin(u) || row.created_by === u.username;
  if (e === 'custody') return isFin(u) || row.created_by === u.username;   // الأوبريشن يرى العُهد التي سجلها هو فقط
  if (e === 'interactions') return !(u.role === 'accountant' && row.lead);
  // 2026-12-07 (قرار محمد): المحاسب ما يشوفش العملاء ولا كشوف حساباتهم — دي للمدير المالي. الموردين والملاك تفضل معاه.
  if (u.role === 'accountant' && (e === 'parties' || e === 'ledger')) { const code = e === 'parties' ? row.code : row.party; if (code && clientCodes().has(String(code))) return false; }
  return true;
}
function rowOf(e, code) { return K.computeAll().R[e].find(r => r.code === code) || null; }

// ---------- قواعد المهام والمصروفات عند الإنشاء والتعديل (تُستدعى من prepare في server.js) ----------
function rules(e, out, full, existing, u, bad, forbid) {
  if (e === 'tasks') {
    if (existing) {
      if (!(isMgr(u) || existing.created_by === u.username)) throw forbid('تعديل المهمة لمن كلّف بها أو للإدارة');
      if (['مكتملة', 'ملغاة'].includes(existing.status)) throw bad('لا يمكن تعديل مهمة مكتملة أو ملغاة');
    } else { out.status = 'جديدة'; out.requested_by = u.name || u.username;
      //       2026-12-13 (محمد): لا فتح مهمة بدون احتياجات + أمان + معيار إقفال + مصدر وناتج
      { const v = (k) => String((out[k] !== undefined ? out[k] : (full && full[k])) == null ? '' : (out[k] !== undefined ? out[k] : full[k])).trim();
        const miss = [];
        if (!v('req_text')) miss.push('المتطلبات المكتوبة (req_text)');
        if (!v('sec_audience')) miss.push('مين يشوف المهمة (sec_audience)');
        if (!v('sec_sensitive')) miss.push('هل فيها بيانات حساسة؟ نعم/لا (sec_sensitive)');
        if (!v('sec_level')) miss.push('مستوى الحساسية (sec_level)');
        if (!v('close_criteria')) miss.push('معيار الإقفال (close_criteria)');
        if (!v('origin_source')) miss.push('جاي منين — مصدر الطلب (origin_source)');
        if (!v('origin_ref')) miss.push('جاي منين — الكيان المرتبط (origin_ref)');
        if (!v('target_output')) miss.push('إلى أين — الناتج المطلوب (target_output)');
        if (!v('target_receiver')) miss.push('إلى أين — مَن يستلمه (target_receiver)');
        if (miss.length) throw bad('لن تُفتح المهمة قبل أن تحدّد: ' + miss.join(' · '));
        if (!['نعم','لا'].includes(v('sec_sensitive'))) throw bad('بها بيانات حساسة؟ اختر «نعم» أو «لا».');
        if (!['عادي','حساس','سري'].includes(v('sec_level'))) throw bad('مستوى الحساسية: عادي أو حساس أو سري.');
      } }
    //     p57: لا شغل بدون بند — على المخرجات فقط. وظيفة الدور ليس لها بند
    { const kd = out.kind !== undefined ? out.kind : (existing ? existing.kind : 'مخرج');
      const pi = out.plan_item !== undefined ? out.plan_item : (existing ? existing.plan_item : '');
      if (kd === 'مخرج' && !String(pi || '').trim() && (!existing || (out.kind === 'مخرج' && String(existing.kind || '') !== 'مخرج'))) throw bad('المخرج يجب أن يكون له بند في الخطة. اربطه ببند، أو اختر «وظيفة دور» إن كانت وظيفة متكررة.'); }
    //     p57b: لا اعتماد بدون إثبات — أي انتقال لـ«بانتظار الاعتماد» يلزم معه دليل
    { const st = out.status !== undefined ? out.status : (existing ? existing.status : 'جديدة');
      const pf = String((out.proof_url !== undefined ? out.proof_url : (existing ? existing.proof_url : '')) || '').trim();
      const entering = st === 'بانتظار الاعتماد' && (!existing || String(existing.status || '') !== 'بانتظار الاعتماد');
      if (entering && !pf) throw bad('لا اعتماد بلا إثبات: أرفق الإثبات (رابط لقطة أو ملفًا أو رقم مرجع) في خانة «الإثبات» أولًا، ثم أرسل المهمة للاعتماد.');
      if (entering && pf.length < 4) throw bad('الإثبات قصير جداً — اكتب رابطاً أو مرجعاً واضحاً (٤ أحرف على الأقل).');
      if (entering) out.proof_at = out.proof_at || new Date().toISOString(); }
  }
  if (e === 'expenses') {
    if (!(+full.amount > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
    if (existing) {
      if (!(isFin(u) || existing.created_by === u.username)) throw forbid('تعديل المصروف لصاحب الطلب أو للمالية');
      if (existing.status !== 'بانتظار الاعتماد') throw bad('لا يمكن تعديل مصروف بعد اعتماده أو رفضه');
      //       قرار المصروف (اعتماد / رفض) من زر الاعتماد فقط — لا من حفظ التعديلات (PH-10-F09)
      if (['status', 'decided_by', 'decided_at', 'decision_note'].some(k => k in out && (out[k] ?? '') !== (existing[k] ?? ''))) throw bad('اعتماد المصروف أو رفضه من زر (اعتماد المصروف) / (رفض) فقط، لا من حفظ التعديلات');
    } else { out.status = 'بانتظار الاعتماد'; out.requested_by = u.name || u.username; out.decided_by = out.decided_at = out.decision_note = null; }
  }
}

function removeAttachmentsFor(e, code) {
  for (const a of D.db.prepare('SELECT id, stored FROM attachments WHERE entity=? AND ref_code=?').all(e, code)) { try { require('./actionlog').purgeFileSafe(path.join(FILES_DIR, a.stored), 'حذف مرفق', { by: 'system', role: 'system' }); } catch {} D.db.prepare('DELETE FROM attachments WHERE id=?').run(a.id); }
  D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
}

// ---------- التحقق بخطوتين ----------
// يُستدعى عند تسجيل الدخول بعد التأكد من كلمة المرور. يرجع true لو الكود صحيح (كود التطبيق أو كود استرجاع يُستهلك).
function check2fa(userRow, code) {
  const step = T.verify(userRow.totp_secret, code, userRow.totp_last);
  if (step !== null) { D.db.prepare('UPDATE users SET totp_last=? WHERE id=?').run(step, userRow.id); return true; }
  // 2026-12-22 (أمر main): الأكواد الاحتياطية اتشالت من هنا — كانت sha256 بدون ملح وبدون أي عدّاد محاولات،
  // فكانت بتتخطى قفل recovery.verify بالكامل. كل الأكواد الاحتياطية (القديمة والجديدة) بتتفحص في recovery.verify بس.
  return false;
}

// 2026-12-22: فحص «كود حالي» في شاشات 2FA — TOTP أو كود استرجاع (بالقفل الموحّد)
function check2faOrRecovery(userRow, code, ip) {
  if (check2fa(userRow, code)) return true;
  try { return !!require('./recovery').verify(userRow.id, code, ip).ok; } catch (e) { return false; }
}
// كل ما يخص طرفاً واحداً حسب صلاحيات المستخدم (تستخدمها صفحة الطرف والمساعد)
function partyOverview(pcode, u, visibleRow, canSeeFin) {
  const c = K.computeAll(); const pa = c.maps.par.get(pcode); if (!pa || !canSeeRow('parties', pa, u)) return null; const fin = canSeeFin(u); const R = c.R; const code = pa.code;
  const can = (e) => M.entities[e].read.includes(u.role); const vis = (e, rows) => can(e) ? rows.filter(r => canSeeRow(e, r, u)).map(r => visibleRow(e, r, u)) : [];
  const mineOwnE = require('./linking').ownerTruckSet(code);
  const ops = !can('operations') ? [] : R.operations.filter(o => (o.client === code || o.supplier === code || o._o1 === code || o._o2 === code || o.broker === code) && canSeeRow('operations', o, u)).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
  return { party: visibleRow('parties', pa, u), is_client: pa.type.startsWith('عميل'), last_op: pa.last_op,
    health: fin && pa._health ? { score: pa.health, label: pa.health_label, factors: pa._health } : null,
    rating: require('./rating').viewOf(pa, fin),
    offers: vis('offers', R.offers.filter(o => o.client === code).sort((a, b) => (b.date || '').localeCompare(a.date || ''))).slice(0, 50),
    operations: vis('operations', ops).slice(0, 100), ops_total: ops.length, ops_active: ops.filter(o => ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status)).length,
    trucks: vis('trucks', R.trucks.filter(t => t.supplier === code || mineOwnE.has(t.code))), drivers: vis('drivers', R.drivers.filter(d => (c.maps.supDrivers.get(code) || new Set()).has(d.code))),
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
  // ---- مستندات الأطراف: المالك والسواق (قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main) ----
  // الـentity والملكية من الحساب نفسه (partydocs.target)، والنوع اقتراح مش اعتماد،
  // والاعتماد من التشغيل بس — والرفض بيفضل ظاهر لصاحبه بسببه.
  if (p[0] === 'party-docs') {
    const PD = require('./partydocs');
    try {
      if (method === 'GET') {
        let truck = null, qs = null;
        try { const sp = new URL(String(req.url || ''), 'http://x').searchParams; truck = sp.get('truck'); qs = sp.get('review'); } catch (e) { truck = null; qs = null; }
        if (p[1] === 'queue') return send(res, 200, PD.queue({ u, review: qs })), true;   // طابور التشغيل
        return send(res, 200, PD.mine({ u, truck })), true;
      }
      const b = (await readBody(req, 12e6)) || {};
      if (p[1] === 'kind') return send(res, 200, PD.setKind({ u, id: p[2] || b.id, kind: b.kind })), true;
      if (p[1] === 'decide') return send(res, 200, PD.decide({ u, id: p[2] || b.id, ok: b.ok === true, reason: b.reason })), true;
      return send(res, 200, await PD.upload({ u, body: b })), true;
    } catch (e) {
      if (e && e.status) { const body = { error: e.message }; if (e.code) body.code = e.code; return send(res, e.status, body), true; }
      throw e;
    }
  }
  // ---- جهات الاتصال (CONTACTS-MANAGEMENT — ٢٩ ديسمبر ٢٠٢٦) ----
  // دفتر على حساب الطرف نفسه: إضافة/تعديل/حذف/استيراد/تصدير. الملكية من الجلسة (contacts.partyOf).
  if (p[0] === 'contacts') {
    const CT = require('./contacts');
    try {
      if (method === 'GET' && p[1] === 'export') return send(res, 200, CT.exportAll({ u })), true;
      if (method === 'GET') return send(res, 200, CT.list({ u })), true;
      if (method === 'POST' && p[1] === 'import') return send(res, 200, CT.importMany({ u, body: (await readBody(req, 12e6)) || {} })), true;
      if (method === 'POST') return send(res, 200, CT.add({ u, body: (await readBody(req, 2e6)) || {} })), true;
      if (method === 'PUT' && p[1]) return send(res, 200, CT.edit({ u, id: p[1], body: (await readBody(req, 2e6)) || {} })), true;
      if (method === 'DELETE' && p[1]) return send(res, 200, CT.remove({ u, id: p[1] })), true;
    } catch (e) {
      if (e && e.status) { const body = { error: e.message }; if (e.code) body.code = e.code; return send(res, e.status, body), true; }
      throw e;
    }
    throw nf();
  }
  // ---- مستندات ديزل على العميل (شاشة الأوبس — ٢٩ ديسمبر ٢٠٢٦) ----
  // الاتجاه هنا عكس party-docs: التشغيل بيرفع ورق من ديزل على العميل، والملف بيظهر في «مستنداتي» عنده.
  if (p[0] === 'client-docs') {
    const CD = require('./clientdocs');
    try {
      if (method === 'GET' && p[1] === 'parties') {
        let q = ''; try { q = new URL(String(req.url || ''), 'http://x').searchParams.get('q') || ''; } catch (e) { q = ''; }
        return send(res, 200, CD.searchParties({ u, q })), true;
      }
      if (method === 'GET' && ((p[1] === 'file' && p[2]) || (p[1] && p[2] === 'file'))) {
        const f = CD.file({ u, id: p[1] === 'file' ? p[2] : p[1] });
        require('./extras').sendStored(res, new URL(String(url || req.url || ''), 'http://x'), f.stored, f.name, nf);
        return true;
      }
      if (method === 'GET') {
        let party = ''; try { party = new URL(String(req.url || ''), 'http://x').searchParams.get('party') || ''; } catch (e) { party = ''; }
        return send(res, 200, CD.list({ u, party })), true;
      }
      if (method === 'DELETE' && p[1]) return send(res, 200, CD.remove({ u, id: p[1] })), true;
      if (method === 'POST') return send(res, 200, CD.upload({ u, body: (await readBody(req, 12e6)) || {} })), true;
    } catch (e) {
      if (e && e.status) { const body = { error: e.message }; if (e.code) body.code = e.code; return send(res, e.status, body), true; }
      throw e;
    }
    throw nf();
  }
  if (p[0] === 'attachments') {
    const access = (entity, code) => {
      if (!M.ATTACH_ENTITIES.includes(entity)) throw bad('نوع السجل لا يقبل مرفقات'); const def = M.entities[entity]; if (!def.read.includes(u.role)) throw forbid();
      const row = rowOf(entity, code); if (!row || !canSeeRow(entity, row, u)) throw nf('السجل غير موجود'); return { def, row };
    };
    //     المرفقات التي فيها أرقام (فاتورة / إيصال / عقد) يراها من يرى الماليات فقط، ومن رفعها
    const seeAtt = (a) => canSeeFin(u) || !M.FIN_ATTACH_KINDS.includes(a.kind) || a.created_by === u.username;
    if (method === 'GET' && !p[1]) {
      const entity = url.searchParams.get('entity'), code = url.searchParams.get('code'); access(entity, code);
      const rows = D.db.prepare('SELECT id,kind,name,mime,size,note,created_at,created_by FROM attachments WHERE entity=? AND ref_code=? ORDER BY id DESC').all(entity, code);
      return send(res, 200, rows.filter(seeAtt).map(r => Object.assign(r, { inline: INLINE.has(path.extname(r.name).toLowerCase()), can_delete: isMgr(u) || r.created_by === u.username }))), true;
    }
    if (method === 'GET' && p[1] && p[2] === 'file') {
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(+p[1]); if (!a) throw nf(); access(a.entity, a.ref_code); if (!seeAtt(a)) throw nf();
      if (require('./docacl').legacyGate({ u, a, ip: (req.socket && req.socket.remoteAddress) || null, forbid, send, res })) return true;   // 2026-12-15: لا ملف رخصة خام من أي مسار — حتى الأوبريشن
      const full = path.join(FILES_DIR, a.stored); if (!fs.existsSync(full)) throw nf('الملف غير موجود على الخادم');
      const ext = path.extname(a.name).toLowerCase(); const dl = url.searchParams.get('dl') === '1' || !INLINE.has(ext);
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `${dl ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(a.name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'" });
      fs.createReadStream(full).pipe(res); return true;
    }

    //     صفحة المرفق PDF كصورة — معاينة داخل الشاشة من غير عارض PDF الخاص بالمتصفح (طلب محمد 2026-12-10)
    if (method === 'GET' && p[1] && p[2] === 'page') {
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(+p[1]); if (!a) throw nf();
      access(a.entity, a.ref_code); if (!seeAtt(a)) throw nf();
      if (require('./docacl').legacyGate({ u, a, ip: (req.socket && req.socket.remoteAddress) || null, forbid, send, res })) return true;   // 2026-12-15: معاينة الصفحة أيضًا مختومة
      const full = path.join(FILES_DIR, path.basename(String(a.stored || '')));
      if (!fs.existsSync(full)) throw nf('الملف غير موجود على الخادم');
      const ext = path.extname(a.name).toLowerCase();
      let head = '';
      try { const fd = fs.openSync(full, 'r'); const b = Buffer.alloc(5); fs.readSync(fd, b, 0, 5, 0); fs.closeSync(fd); head = b.toString('latin1'); } catch (e) { head = ''; }
      if (ext !== '.pdf' || head !== '%PDF-') return send(res, 400, { error: 'هذه الصفحة للمستندات الممسوحة (PDF) فقط.' }), true;
      const pg = Math.max(1, Math.min(20, +url.searchParams.get('p') || 1));
      let key = '';
      try { const st = fs.statSync(full); key = crypto.createHash('sha1').update(String(a.stored || a.name) + '|' + st.size + '|' + Math.floor(st.mtimeMs)).digest('hex').slice(0, 16); } catch (e) { key = ''; }
      const cacheDir = path.join(os.tmpdir(), 'dz-attach-page');
      const cached = key ? path.join(cacheDir, 'pv-' + key + '-' + pg + '.png') : '';
      let pbuf = null;
      if (cached && fs.existsSync(cached)) { try { pbuf = fs.readFileSync(cached); } catch (e) { pbuf = null; } }
      if (!pbuf) {
        const pr = DR.renderPdf(full, { dpi: 170, maxPages: pg });
        if (!pr.ok || !pr.pages.length) return send(res, 503, { error: 'تعذر إخراج صورة الصفحة الآن: ' + (pr.reason || 'لا يوجد محرك رندر') }), true;
        const hit = pr.pages.find((x) => x.page === pg);
        if (!hit) { DR.cleanup(pr.pages.map((x) => x.path)); return send(res, 404, { error: 'المستند يحتوي على ' + pr.pages.length + ' صفحة — لا توجد صفحة ' + pg + '.', pages: pr.pages.length }), true; }
        try { pbuf = fs.readFileSync(hit.path); } catch (e) { pbuf = null; }
        DR.cleanup(pr.pages.map((x) => x.path));
        if (!pbuf) return send(res, 503, { error: 'الرندر طلع من غير ملف صورة.' }), true;
        if (cached) {
          try {
            fs.mkdirSync(cacheDir, { recursive: true });
            for (const f of fs.readdirSync(cacheDir)) { const fp2 = path.join(cacheDir, f); try { if (Date.now() - fs.statSync(fp2).mtimeMs > 7 * 864e5) fs.unlinkSync(fp2); } catch (e) {} }
            fs.writeFileSync(cached, pbuf); fs.chmodSync(cached, 0o600);
          } catch (e) {}
        }
      }
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': pbuf.length, 'Cache-Control': 'private, max-age=600' });
      return res.end(pbuf), true;
    }
    if (method === 'POST' && !p[1]) {
      const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'attachments', _ik);
      if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس المفتاح = نفس المرفق، لا صف مرفق آخر
      const b = await readBody(req, 12e6);
      // قرار محمد 2026-12-13: العميل يرفع صور البضاعة التي صوّرها في الطلب — على سجله هو فقط، وصور فقط
      const portalAttach = u.role === 'portal';
      let def, row;
      if (portalAttach) {
        const ent = String(b.entity || ''), rc = String(b.code || '');
        // OWNER-SELF-TRUCK (١ يناير ٢٠٢٧): صورة على عربيته هو (زوايا العربية) — نفس فحص الملكية تحت.
        //   النوع بيتثبّت «صورة» لحساب البوابة، فمفيش رفع PDF ولا مستندات من هنا.
        if (!['offers', 'operations', 'trucks'].includes(ent)) throw forbid('حساب البوابة يرفع صور على طلباته وعربياته بس');
        const r0 = D.getRow(ent, rc); if (!r0) throw nf('السجل غير موجود');
        const pcode = String(u.party || ''); if (!pcode) throw nf('السجل غير موجود');
        const mine = [r0.client, r0.supplier, r0.owner1, r0.owner2].some(x => String(x || '') === pcode);
        if (!mine) throw nf('السجل غير موجود');
        def = M.entities[ent]; row = r0;
      } else {
        const acc = access(String(b.entity || ''), String(b.code || '')); def = acc.def; row = acc.row;
        if (!(def.update.includes(u.role) || def.create.includes(u.role))) throw forbid('لا تملك صلاحية إضافة مرفقات لهذا السجل');
      }
      const name = path.basename(String(b.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).slice(0, 150); const ext = path.extname(name).toLowerCase();
      if (!name || !TYPES[ext]) throw bad('نوع الملف غير مسموح. المسموح: PDF، صور (JPG / PNG / WEBP / GIF)، Word، Excel، نص');
      const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64'); if (!buf.length) { const e = bad('الملف فارغ'); e.code = 'FILE_EMPTY'; throw e; } if (buf.length > MAX_FILE) { const e = bad('حجم الملف أكبر من ٨ ميجابايت'); e.code = 'FILE_TOO_LARGE'; throw e; }
      if (!MAGIC[ext](buf)) { const e = bad('محتوى الملف لا يطابق امتداده'); e.code = 'FILE_TYPE_MISMATCH'; throw e; }
      // STAFF-UPLOAD-REASON (٣٠ ديسمبر ٢٠٢٦): الستاف اللي بيرفع بدل حد لازم يكتب السبب — العميل والسواق
      // بيرفعوا ورَقهم بنفسهم، والسبب بالنسبة لهم بلا معنى. الرفع من المكتب بسبب مكتوب + سطر تدقيق بالسبب.
      const _staffReason = portalAttach ? null : String(b.reason || b.note || '').trim();
      if (!portalAttach && _staffReason.length < 3) { const _e = bad('الرفع من المكتب محتاج سبب مكتوب (٣ حروف على الأقل) في reason — بيقول ليه بترفع بدل صاحب المستند.'); _e.code = 'UPLOAD_REASON_REQUIRED'; throw _e; }
      let kind;
      if (portalAttach) kind = 'صورة';
      else {
        const _UP = require('./uploads');
        kind = _UP.canonKind(b.kind, M.FIXED.attach_kinds);
        if (!kind) { const er = bad('نوع المرفق غير معروف: «' + String(b.kind || '') + '». اختار نوع من القايمة.'); er.code = 'KIND_NOT_ALLOWED'; er.en = 'Unknown attachment type: "' + String(b.kind || '') + '". Choose one from the list.'; throw er; }
      }
      if (portalAttach && !['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) throw bad('صور البضاعة: JPG أو PNG أو WEBP فقط');
      // 2026-12-15 (قرار محمد): كل صورة تقول من أين جاءت. الرخص والتأمين كاميرا فقط — والرفض على السيرفر لا الشاشة.
      const SRC = require('./imgsrc'); const _sm = SRC.meta(b); SRC.check(kind, _sm.source, { staff: !portalAttach });   // OPS-MGR-DRIVER-FILE: الرفع من المكتب بيقبل مصدر «office» (مسح ضوئي) — البوابة لأ
      // D28: تصريح الموقع — اختياري في العموم، وإجباري عند تأكيد بيانات الشحنة (رفع إثبات التسليم POD) لما المفتاح يتفعّل
      const geoLat = (b.lat != null && b.lat !== '' && Number.isFinite(+b.lat)) ? +b.lat : null; const geoLng = (b.lng != null && b.lng !== '' && Number.isFinite(+b.lng)) ? +b.lng : null;
      let gpsReq = false; try { gpsReq = require('./flags').flagOn(D.getSettings().gps_required_on_pod); } catch (e) { }
      if (gpsReq && String(b.entity || '') === 'operations' && kind === K.POD_KIND && (geoLat == null || geoLng == null)) throw bad('يجب تسجيل موقعك قبل تأكيد استلام الشحنة (POD). فعّل الموقع في التطبيق وحاول مرة أخرى.');
      const stored = crypto.randomBytes(16).toString('hex') + ext;
      fs.mkdirSync(FILES_DIR, { recursive: true }); fs.writeFileSync(path.join(FILES_DIR, stored), buf, { mode: 0o600 });
      const id = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,source,shot_at,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(b.entity, row.code, kind, name, TYPES[ext], buf.length, stored, String(b.note || '').slice(0, 300) || null, D.now(), u.username, _sm.source, _sm.shot_at, _sm.lat == null ? geoLat : _sm.lat, _sm.lng == null ? geoLng : _sm.lng).lastInsertRowid;
      D.audit(u.username, 'attach', b.entity, row.code, { name, kind, size: buf.length, lat: geoLat, lng: geoLng }); D.bump();
      // STAFF-UPLOAD-REASON: أثر مستقل باسم الحدث والسبب — يتقرأ لوحده في التدقيق (مش مدفون في حقل).
      if (!portalAttach) { try { D.audit(u.username, 'attach_staff_reason', b.entity, row.code, { id: Number(id), kind, reason: _staffReason.slice(0, 300) }); } catch (e) { } }
      const _out = { id: Number(id) }; IDM.save(u.id, 'attachments', _ik, _out); return send(res, 200, _out), true;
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
    if (p[2] === 'start') { if (!(mine || mgr)) throw forbid('بدء المهمة للمكلّف بها'); if (t.status !== 'جديدة') throw bad('المهمة ليست جديدة'); D.audit(u.username, 'task_start', 'tasks', t.code, {}); NT.taskFlow(t.code, t, 'started', u); return set({ status: 'قيد التنفيذ' }); }
    // 2026-12-19 (DEF-07): مفيش مسار كان بيرجّع بند مقفول — أي إقفال بالغلط كان نهائي
    if (p[2] === 'reopen') { if (!(mine || mgr || owner)) throw forbid('إرجاع البند للمكلّف أو المدير أو المالك');
      if (String(t.status || '') !== 'مكتملة') throw bad('البند مش مقفول — مش محتاج إرجاع');
      const reason = String(b.reason || '').trim().slice(0, 300); if (!reason) throw bad('اكتب سبب الإرجاع (مطلوب للتدقيق)');
      D.tx(() => D.update('tasks', t.code, { status: 'قيد التنفيذ' }, u.username));
      D.audit(u.username, 'task_reopen', 'tasks', t.code, { reason, from: 'مكتملة', to: 'قيد التنفيذ' });
      return send(res, 200, { ok: true, status: 'قيد التنفيذ', reason }), true; }
    if (p[2] === 'done') { if (!(mine || mgr)) throw forbid('إنهاء المهمة للمكلّف بها'); if (!['جديدة', 'قيد التنفيذ'].includes(t.status)) throw bad('المهمة ليست قيد التنفيذ');
      const pf = String(b.proof_url || '').trim().slice(0, 500) || String(t.proof_url || '').trim();
      const pk = String(b.proof_kind || t.proof_kind || '').trim();
      if (!pf) throw bad('لا إقفال بلا إثبات: أرفق الإثبات (لينك أو صورة أو فيديو) في المهمة أولًا، ثم أغلقها.');
      if (!['لينك','صورة','فيديو'].includes(pk)) throw bad('نوع الإثبات لازم يكون واحد من تلاتة: لينك أو صورة أو فيديو (proof_kind).');
      if (pk === 'لينك') { if (!/^https?:\/\/[^\s]+\.[^\s]{2,}$/i.test(pf)) throw bad('الإثبات «لينك» يجب أن يكون رابطًا كاملًا يبدأ بـhttp أو https وفيه دومين.'); }
      if (pk === 'صورة' && !/\.(png|jpe?g|webp|gif|pdf)$/i.test(pf)) throw bad('إثبات «صورة» يجب أن يكون ملف صورة أو PDF (.png/.jpg/.webp/.gif/.pdf).');
      if (pk === 'فيديو' && !/\.(mp4|mov|webm|m4v)$/i.test(pf)) throw bad('إثبات «فيديو» يجب أن يكون (.mp4/.mov/.webm/.m4v).');
      D.audit(u.username, 'task_done', 'tasks', t.code, { proof_kind: pk, proof: pf.slice(0, 120) });
      if (t.needs_approval === 'نعم') NT.taskFlow(t.code, t, 'review', u); return set(t.needs_approval === 'نعم' ? { status: 'بانتظار الاعتماد', done_at: today, result: note || t.result || null, proof_url: pf, proof_kind: pk, proof_at: t.proof_at || new Date().toISOString() } : { status: 'مكتملة', done_at: today, result: note || t.result || null, proof_url: pf, proof_kind: pk, proof_at: t.proof_at || new Date().toISOString() }); }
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
    require('./fastlogin').guardMoney();   // 2026-12-17 (قرار main): نفس القاعدة على اعتماد المصروفات — من غير أي خطوة زيادة على الموظف
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١ مالي)
    if (!require('./scope').moneyBoss(u)) throw forbid('اعتماد المصروفات لمدير الحسابات ومدير النظام فقط'); const x = rowOf('expenses', p[1]); if (!x) throw nf(); if (x.status !== 'بانتظار الاعتماد') throw bad('تم البتّ في هذا المصروف بالفعل');
    if (x.created_by === u.username) throw forbid('لا تعتمد مصروفاً طلبته بنفسك — يعتمده مسؤول مالي آخر (مدير النظام أو مدير الحسابات).');
    { const _mt = require('./moneytiers').check(u, x.amount); if (!_mt.ok) throw forbid(_mt.msg); }   // 2026-12-18: شرائح الاعتماد المعتمدة من محمد   // فصل الصلاحيات في المصروفات (PH-10-F09): صاحب الطلب ما يعتمدش طلبه مهما كان دوره
    // EXPENSE-LIMIT-BYPASS-ON-APPROVE (٢ يناير ٢٠٢٧): السقف كان على الإنشاء بس. فوق السقف
    // مابيتعتمدش غير بصلاحية أعلى (مالك/أدمن/تنفيذي/مدير مالي)، والقرار بيتسجل.
    if (p[2] === 'approve') {
      const _el = require('./expenselimit').checkApprove(x, u);
      if (!_el.ok) throw forbid(_el.message);
      if (_el.above) { try { D.audit(u.username, 'expense_approve_above_cap', 'expenses', x.code, { amount: x.amount, cap: _el.cap, role: require('./expenselimit').roleOf(u) }); } catch (e) {} }
    }
    // 2026-12-18 (بند ٤٥٢ — «مفيش إنفاق بدون المالك»): فوق سقف التأكيد أو على حساب بنكي جديد، الاعتماد بيتحجز
    // لحد تأكيد المالك. المفتاح money_owner_confirm مطفي افتراضيًا = صفر تغيير في السلوك.
    if (p[2] === 'approve') require('./spendgate').check({ entity: 'expenses', code: x.code, amount: x.amount, cur: 'EGP', requester: x.created_by || null, party: x.payee || x.category || null, user: u, bad: bad, NT: NT });
    const b = await readBody(req); const note = String(b.note || '').trim().slice(0, 500); if (p[2] === 'reject' && !note) throw bad('اكتب سبب الرفض');
    const PP = require('./payproof'); let pp = { patch: {} }; if (p[2] === 'approve') { pp = PP.proofOf('expenses', x, b.verified === true, u); if (pp.missing) return send(res, 400, { error: pp.msg || PP.MSG, need_proof: true }), true; }
    D.tx(() => { D.update('expenses', x.code, Object.assign({ status: p[2] === 'approve' ? 'معتمد' : 'مرفوض', decided_by: u.name || u.username, decided_at: K.todayISO(), decision_note: note || null }, pp.patch), u.username); D.audit(u.username, p[2] === 'approve' ? 'expense_approve' : 'expense_reject', 'expenses', x.code, { amount: x.amount ?? null, category: x.category || null, payee: x.payee || null, note: note || null }); });
    NT.expenseFlow(x.code, x, p[2] === 'approve' ? 'approved' : 'rejected', u);   // التوسعة: قرار المصروف للطالب
    if (p[2] === 'approve') require('./moneyreview').addIfNeeded({ entity: 'expenses', code: x.code, amount: x.amount, cur: 'EGP', user: u, isTest: D.isTestVal(x.is_test) });   // 2026-12-18: اعتماد محاسب يدخل مراجعة المدير
    return send(res, 200, { ok: true }), true;
  }

  // ---- إلغاء مصروف معتمد: لا يُحذف، يُلغى بسبب ويخرج من حساب الربح ----
  if (p[0] === 'expenses' && p[1] && p[2] === 'void' && method === 'POST') {
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١ مالي)
    if (!require('./scope').moneyBoss(u)) throw forbid('إلغاء المصروفات لمدير الحسابات ومدير النظام فقط'); const x = rowOf('expenses', p[1]); if (!x) throw nf(); if (x.status !== 'معتمد') throw bad('الإلغاء للمصروف المعتمد فقط');
    const b = await readBody(req); const note = String(b.note || b.reason || '').trim().slice(0, 300); if (!note) throw bad('اكتب سبب الإلغاء');
    D.tx(() => { D.update('expenses', x.code, { status: 'ملغى', decided_by: u.name || u.username, decided_at: K.todayISO(), decision_note: 'ملغى: ' + note }, u.username); D.audit(u.username, 'expense_void', 'expenses', x.code, { amount: x.amount ?? null, reason: note }); });
    NT.expenseFlow(x.code, x, 'void', u);   // التوسعة: إلغاء المصروف للطالب
    return send(res, 200, { ok: true }), true;
  }

  // ---- صفحة الطرف الكاملة ----
  if (p[0] === 'party360' && p[1] && method === 'GET') { const out = partyOverview(p[1], u, visibleRow, canSeeFin); if (!out) throw nf('الطرف غير موجود'); return send(res, 200, out), true; }

  // ---- التحقق بخطوتين (إعداد / تفعيل / إيقاف) ----
  if (p[0] === '2fa' && (FEATURES.twofa || (u && require('./otp').enforced(u.id)))) {
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id); const OTP = require('./otp'); const required = !!D.getSettings().require_2fa || OTP.staffRole(row.role);
    if (method === 'GET') return send(res, 200, { username: row.username, enabled: !!row.totp_enabled, required, enforced: OTP.enforced(u.id), grace_until: OTP.graceOf(u.id), last_used: row.totp_last || null, last_used_at: row.totp_last ? new Date(Number(row.totp_last) * 30000).toISOString() : null, deadline: OTP.TWOFA_DEADLINE ? OTP.TWOFA_DEADLINE() : null, recovery_left: (() => { try { const RC = require('./recovery'); return RC.status(u.id).unused + RC.status(u.id).legacy_unused; } catch (e) { return 0; } })(), recovery_legacy: (() => { try { return require('./recovery').status(u.id).legacy_unused; } catch (e) { return 0; } })(), recovery_legacy_deadline: (() => { try { return require('./recovery').legacyDeadline(); } catch (e) { return null; } })() }), true;
    const b = await readBody(req);
    if (method === 'POST' && p[1] === 'setup') {
      if (row.totp_enabled) throw bad('التحقق بخطوتين مفعّل بالفعل'); if (!D.checkPw(String(b.password || ''), row.salt, row.hash)) throw bad('اكتب كلمة المرور الحالية قبل إعداد مفتاح جديد.'); const secret = T.newSecret();
      D.db.prepare('UPDATE users SET totp_secret=?, totp_enabled=0, totp_last=NULL WHERE id=?').run(secret, u.id);
      return send(res, 200, { secret, uri: T.uri(secret, row.username, D.getSettings().company_name || 'Operations') }), true;
    }
    if (method === 'POST' && p[1] === 'enable') {
      if (row.totp_enabled) throw bad('مفعّل بالفعل'); if (!row.totp_secret) throw bad('ابدأ الإعداد أولاً'); const step = T.verify(row.totp_secret, b.code, null); if (step === null) throw bad('الكود غير صحيح. تأكد من الوقت في موبايلك وجرّب الكود الحالي.');
      const rc = require('./recovery').generate(u.id, (req && req.socket && req.socket.remoteAddress) || null); D.db.prepare('UPDATE users SET totp_enabled=1, totp_last=?, totp_recovery=NULL WHERE id=?').run(step, u.id);
      D.audit(u.username, '2fa_enable', 'users', u.username); if (dropMeta) dropMeta(u.id); return send(res, 200, { ok: true, recovery: rc }), true;
    }
    if (method === 'POST' && p[1] === 'recovery') {   // تجديد أكواد الطوارئ من شاشة الموظف (شاشة التحقق الدائمة)
      if (!row.totp_enabled) throw bad('التحقق بخطوتين غير مفعَّل');
      if (!check2faOrRecovery(row, b.code, (req && req.socket && req.socket.remoteAddress) || null)) throw bad('كود التحقق غير صحيح');
      const rc = require('./recovery').generate(u.id, (req && req.socket && req.socket.remoteAddress) || null);
      D.audit(u.username, '2fa_recovery_regen', 'users', u.username, { via: 'my2fa_screen' });
      return send(res, 200, { ok: true, recovery: rc }), true;
    }
    if (method === 'POST' && p[1] === 'disable') {
      if (!row.totp_enabled) throw bad('غير مفعّل'); if (required && b.acknowledge_risk !== true) throw bad('التحقق بخطوتين إلزامي على حسابك. لو مصمم توقفه، يجب تأكيد إنك قريت التحذير وفهمت المخاطرة.');
      if (!D.checkPw(String(b.password || ''), row.salt, row.hash)) throw bad('كلمة المرور غير صحيحة'); if (!check2fa(row, b.code)) throw bad('كود التحقق غير صحيح');
      D.db.prepare('UPDATE users SET totp_enabled=0, totp_secret=NULL, totp_recovery=NULL, totp_last=NULL WHERE id=?').run(u.id); D.audit(u.username, '2fa_disable', 'users', u.username, required ? { waived_required: true, acknowledged_risk: true } : undefined); if (dropMeta) dropMeta(u.id); return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }

  // ---- شاشة إدارة التحقق بخطوتين للمالك بس (بقية الأدوار بتاخد 403) ----
  if (p[0] === 'owner-2fa') {
    const BX = require('./backupx');
    if (!BX.isOwner(u)) throw forbid('شاشة إدارة التحقق بخطوتين لحساب المالك فقط');
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id); const OTP = require('./otp');
    const recLeft = () => { try { const RC = require('./recovery'); const st = RC.status(u.id); return st.unused + st.legacy_unused; } catch (e) { return 0; } };
    if (method === 'GET') return send(res, 200, { username: row.username, enabled: !!row.totp_enabled, required: !!D.getSettings().require_2fa, grace_until: OTP.graceOf(u.id), enforced: OTP.enforced(u.id), recovery_left: recLeft(), last_used: row.totp_last || null, last_used_at: row.totp_last ? new Date(Number(row.totp_last) * 30000).toISOString() : null, deadline: OTP.TWOFA_DEADLINE ? OTP.TWOFA_DEADLINE() : null }), true;
    const b = await readBody(req);
    if (method === 'POST' && p[1] === 'setup') {
      if (row.totp_enabled) throw bad('التحقق بخطوتين مفعَّل بالفعل. وإن أردت مفتاحًا جديدًا فأغلقه أولًا.');
      const secret = T.newSecret();
      D.db.prepare('UPDATE users SET totp_secret=?, totp_enabled=0, totp_last=NULL WHERE id=?').run(secret, u.id);
      return send(res, 200, { secret, uri: T.uri(secret, row.username, D.getSettings().company_name || 'Operations') }), true;
    }
    if (method === 'POST' && p[1] === 'enable') {
      if (row.totp_enabled) throw bad('مفعّل بالفعل'); if (!row.totp_secret) throw bad('ابدأ الإعداد الأول: اضغط «إعداد مفتاح جديد»');
      const step = T.verify(row.totp_secret, b.code, null); if (step === null) throw bad('الكود غير صحيح. تأكد من الوقت في موبايلك وجرّب الكود الحالي.');
      const rc = require('./recovery').generate(u.id, (req && req.socket && req.socket.remoteAddress) || null); D.db.prepare('UPDATE users SET totp_enabled=1, totp_last=?, totp_recovery=NULL WHERE id=?').run(step, u.id);
      D.audit(u.username, '2fa_enable', 'users', u.username, { via: 'owner_screen' }); if (dropMeta) dropMeta(u.id);
      return send(res, 200, { ok: true, recovery: rc }), true;
    }
    if (method === 'POST' && p[1] === 'recovery') {   // تجديد أكواد الطوارئ: لازم كود حالي من التطبيق
      if (!row.totp_enabled) throw bad('التحقق بخطوتين غير مفعَّل');
      if (!check2fa(row, b.code)) throw bad('كود التحقق غير صحيح');
      const rc = require('./recovery').generate(u.id, (req && req.socket && req.socket.remoteAddress) || null);
      D.audit(u.username, '2fa_recovery_regen', 'users', u.username, { via: 'owner_screen' });
      return send(res, 200, { ok: true, recovery: rc }), true;
    }
    if (method === 'POST' && p[1] === 'disable') {   // الإيقاف: كلمة السر أو كود حالي
      if (!row.totp_enabled) throw bad('التحقق بخطوتين غير مفعَّل');
      const okPw = !!(b.password && D.checkPw(String(b.password), row.salt, row.hash)); const okCode = !!(b.code && check2faOrRecovery(row, b.code, (req && req.socket && req.socket.remoteAddress) || null));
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
