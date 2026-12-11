'use strict';
// سياسة إثبات التسليم — قرار محمد 2026-12-10 (رسالة 88077961)
// (١) تاريخ القطع: أي نقلة اتعملت من 2026-12-10 ورايح مفيش قفل مالي ولا فاتورة من غير إثبات تسليم — صفر استثناءات.
// (٢) النقلات اللي قبل التاريخ: تفضل مفتوحة، وتتصفى بقرار مكتوب من المالك بس، وكل استثناء يتسجل (مين/إمتى/أنهي نقلة/السبب بالحرف).
// (٣) الإثبات البديل لما الصورة مش ممكنة: توقيع العميل أو كود ٤ أرقام، بيتسجلوا في نفس مكان الإثبات ومعلّم عليهم إنهم بديل.
const D = require('./db');
const K = require('./compute');

const CUTOFF_DEFAULT = '2026-12-10';   // الافتراضي لو الإعداد مش متسجل
function cutoff() { try { const s = (D.getSettings && D.getSettings()) || {}; const v = String(s.pod_cutoff || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : CUTOFF_DEFAULT; } catch (e) { return CUTOFF_DEFAULT; } }   // تاريخ القطع من settings.pod_cutoff
const ALT_SIGN = 'إثبات تسليم — توقيع عميل (بديل)';
const ALT_CODE = 'إثبات تسليم — كود عميل (بديل)';
const ALT_PORTAL = 'إثبات تسليم — تأكيد العميل من البوابة';   // قرار محمد 2026-12-11: تأكيد العميل من بوابته إثبات مقبول زي الإذن الموقّع
const ALT_KINDS = [ALT_SIGN, ALT_CODE, ALT_PORTAL];
const POD_LABEL = 'إثبات تسليم مرفوع';

function ensure() {
  D.db.prepare("CREATE TABLE IF NOT EXISTS pod_codes(op_code TEXT PRIMARY KEY, hash TEXT NOT NULL, salt TEXT NOT NULL, issued_at TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used_at TEXT, issued_by TEXT)").run();
  D.db.prepare("CREATE TABLE IF NOT EXISTS pod_exceptions(op_code TEXT PRIMARY KEY, reason TEXT NOT NULL, granted_by TEXT NOT NULL, granted_at TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'المالك')").run();
}

// النقلة داخلة تحت تاريخ القطع؟ (بتاريخ بدء الرحلة)
function inScope(o) {
  const d = String((o && (o.start_date || o.date)) || '').slice(0, 10);
  return !!d && d >= cutoff();
}

function altRows(code) {
  try {
    return D.db.prepare("SELECT kind,name,created_at,created_by FROM attachments WHERE entity='operations' AND ref_code=? AND kind IN (" + ALT_KINDS.map(() => '?').join(',') + ") ORDER BY id").all(String(code), ...ALT_KINDS);   // 2026-12-11: العدد بقى من ALT_KINDS نفسها — كان مثبّت على نوعين فالنوع التالت ماكانش بيتقرا
  } catch (e) { return []; }
}
function alts(code) { return altRows(code).length; }

// إثبات موجود؟ صورة POD أو بديل معتمد
function hasProof(o) { return !!o && (Number(o._pod || 0) > 0 || alts(o.code) > 0); }

// نص البند الناقص في قايمة شروط القفل
function label(o) {
  const n = alts(o && o.code);
  return n ? POD_LABEL : POD_LABEL;
}

function exception(code) { ensure(); return D.db.prepare('SELECT * FROM pod_exceptions WHERE op_code=?').get(String(code)) || null; }

// منح استثناء — بيتنادى من مسار المالك بس (الفحص في المسار نفسه)
function grant(u, code, reason) {
  ensure();
  const why = String(reason || '').trim();
  if (why.length < 10) throw new Error('سبب الاستثناء لازم يتكتب بالحرف (١٠ أحرف على الأقل).');
  const o = K.computeAll().maps.ops.get(String(code));
  if (!o) throw new Error('النقلة غير موجودة');
  if (inScope(o)) throw new Error('النقلة دي بعد تاريخ القطع (' + cutoff() + ') — مفيش استثناء من إثبات التسليم.');
  const prev = exception(code);
  D.db.prepare("INSERT INTO pod_exceptions(op_code,reason,granted_by,granted_at,source) VALUES(?,?,?,?,?) ON CONFLICT(op_code) DO UPDATE SET reason=excluded.reason, granted_by=excluded.granted_by, granted_at=excluded.granted_at")
    .run(String(code), why.slice(0, 500), u.username, K.todayISO(), 'المالك');
  D.audit(u.username, prev ? 'pod_exception_update' : 'pod_exception_grant', 'operations', String(code), { reason: why.slice(0, 300) });
  return exception(code);
}

// تسجيل إثبات بديل (توقيع أو كود) — في نفس جدول الإثباتات ومعلّم كبديل
function addAlt(u, code, kind, payload) {
  const o = K.computeAll().maps.ops.get(String(code));
  if (!o) throw new Error('النقلة غير موجودة');
  if (!['تم التسليم', 'مقفلة مالياً', 'في الطريق'].includes(String(o.status))) throw new Error('الإثبات البديل بيتسجل بعد التحميل/التحرك بس.');
  if (kind === 'code') {
    const v = String(payload || '').replace(/\D/g, '');
    if (v.length !== 4) throw new Error('كود العميل لازم يكون ٤ أرقام.');
    if (D.db.prepare("SELECT 1 FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").get(String(code), ALT_CODE)) throw new Error('فيه كود مسجل للنقلة دي بالفعل.');
    D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?,?)")
      .run(String(code), ALT_CODE, 'كود عميل (بديل)', 'text/plain', 4, '', 'بديل إثبات التسليم — كود قاله العميل للسواق', D.now(), u.username);
    D.audit(u.username, 'pod_alt_code', 'operations', String(code), {});
    return { ok: true, kind: 'code', alt: true };
  }
  if (kind === 'signature') {
    const sig = String(payload || '');
    if (sig.length < 20) throw new Error('التوقيع فاضي — لازم يتسجل توقيع العميل على الشاشة.');
    if (sig.length > 400000) throw new Error('التوقيع كبير جدًا.');
    D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?,?)")
      .run(String(code), ALT_SIGN, 'توقيع عميل (بديل)', 'image/svg+xml', sig.length, sig, 'بديل إثبات التسليم — توقيع العميل على شاشة السواق', D.now(), u.username);
    D.audit(u.username, 'pod_alt_signature', 'operations', String(code), { size: sig.length });
    return { ok: true, kind: 'signature', alt: true };
  }
  throw new Error('نوع الإثبات البديل غير معروف.');
}

// توليد كود ٤ أرقام — بيتقال للعميل على التليفون أو بيتبعتله في تطبيقه، والسواق ما بيشوفهوش من أي مسار
function issueCode(u, code) {
  ensure();
  const o = K.computeAll().maps.ops.get(String(code));
  if (!o) throw new Error('النقلة غير موجودة');
  if (!['تم التحميل', 'في الطريق', 'تم التسليم'].includes(String(o.status))) throw new Error('كود التسليم بيتولد بعد التحميل وقبل القفل.');
  if (hasProof(o)) throw new Error('النقلة عليها إثبات بالفعل — مش محتاجة كود.');
  const crypto = require('node:crypto');
  const digits = String(1000 + (crypto.randomInt(9000)));
  const salt = crypto.randomBytes(8).toString('hex');
  const hash = crypto.createHash('sha256').update(salt + ':' + digits).digest('hex');
  const now = new Date(); const exp = new Date(now.getTime() + 24 * 3600 * 1000);
  D.db.prepare("INSERT INTO pod_codes(op_code,hash,salt,issued_at,expires_at,attempts,used_at,issued_by) VALUES(?,?,?,?,?,0,NULL,?) ON CONFLICT(op_code) DO UPDATE SET hash=excluded.hash, salt=excluded.salt, issued_at=excluded.issued_at, expires_at=excluded.expires_at, attempts=0, used_at=NULL, issued_by=excluded.issued_by")
    .run(String(code), hash, salt, now.toISOString(), exp.toISOString(), u.username);
  D.audit(u.username, 'pod_code_issue', 'operations', String(code), {});
  return { ok: true, code: digits, expires_at: exp.toISOString(), note: 'اقرا الكود للعميل على التليفون — الكود مش بيظهر للسواق في أي شاشة.' };
}

// التحقق من الكود — ٥ محاولات كحد أقصى، وصلاحية ٢٤ ساعة
function verifyCode(u, code, payload) {
  ensure();
  const row = D.db.prepare('SELECT * FROM pod_codes WHERE op_code=?').get(String(code));
  if (!row) throw new Error('مفيش كود متولد للنقلة دي — اطلبه من التشغيل.');
  if (row.used_at) throw new Error('الكود اتستخدم بالفعل.');
  if (new Date(row.expires_at).getTime() < Date.now()) throw new Error('الكود انتهت صلاحيته — اطلب كود جديد.');
  if (Number(row.attempts) >= 5) throw new Error('محاولات كتير على الكود ده — اطلب كود جديد من التشغيل.');
  const v = String(payload || '').replace(/\D/g, '');
  const crypto = require('node:crypto');
  const hash = crypto.createHash('sha256').update(row.salt + ':' + v).digest('hex');
  if (hash !== row.hash) {
    D.db.prepare('UPDATE pod_codes SET attempts=attempts+1 WHERE op_code=?').run(String(code));
    D.audit(u.username, 'pod_code_fail', 'operations', String(code), { attempts: Number(row.attempts) + 1 });
    const e = new Error('الكود غير صحيح. المحاولات المتبقية: ' + (4 - Number(row.attempts)));
    e.attempts_left = 4 - Number(row.attempts);
    throw e;
  }
  const o = K.computeAll().maps.ops.get(String(code));
  D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?,?)")
    .run(String(code), ALT_CODE, 'كود عميل (بديل)', 'text/plain', 4, '', 'بديل إثبات التسليم — كود قاله العميل للسواق', D.now(), u.username);
  D.db.prepare('UPDATE pod_codes SET used_at=? WHERE op_code=?').run(new Date().toISOString(), String(code));
  D.audit(u.username, 'pod_alt_code', 'operations', String(code), {});
  return { ok: true, kind: 'code', alt: true };
}


// تأكيد العميل لاستلام الشحنة من بوابته — إثبات مقبول، مش أقل من الإذن الموقّع (قرار محمد 2026-12-11)
function clientConfirm(u, code, source) {
  ensure();
  const o = K.computeAll().maps.ops.get(String(code));
  if (!o) throw new Error('النقلة غير موجودة');
  if (!['تم التسليم', 'في الطريق'].includes(String(o.status))) throw new Error('تأكيد الاستلام بيتفتح بعد ما الشحنة تتحرك.');
  const dup = D.db.prepare("SELECT id,created_at FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").get(String(code), ALT_PORTAL);
  if (dup) return { ok: true, already: true, at: dup.created_at, kind: ALT_PORTAL };
  const at = D.now();
  const who = (u && (u.name || u.username)) || 'بوابة العميل';
  const note = 'تأكيد العميل على استلام الشحنة من بوابته — ' + String(source || '').slice(0, 160);
  D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?,?)")
    .run(String(code), ALT_PORTAL, 'تأكيد عميل (بوابة)', 'text/plain', note.length, '', note, at, who);
  D.audit(who, 'pod_client_confirm', 'operations', String(code), { source: String(source || '').slice(0, 160), at: at, status: o.status || null, kind: ALT_PORTAL });
  return { ok: true, already: false, at: at, kind: ALT_PORTAL };
}

// كل مسارات إثبات التسليم هنا — server.js مالوش فيه غير سطر واحد (قاعدة التعديل المشترك)
async function serve(p, method, u, req, res, ctx) {
  const { send, forbid, bad, nf, readBody, M, K } = ctx;
  if (p[0] === 'pod-exceptions' && method === 'GET') {   // قرار محمد 2026-12-10: استثناءات إثبات التسليم للنقلات قبل تاريخ القطع
    if (!require('./itperms').isOwner(u)) throw forbid('استثناءات إثبات التسليم للمالك فقط');
    ensure();
    const rows = D.db.prepare('SELECT * FROM pod_exceptions ORDER BY granted_at DESC').all();
    return send(res, 200, { cutoff: cutoff(), rows }), true;
  }
  if (p[0] === 'pod-exceptions' && p[1] && method === 'POST') {   // منح/تعديل استثناء — المالك بس، بسبب مكتوب
    if (!require('./itperms').isOwner(u)) throw forbid('استثناء إثبات التسليم للمالك فقط — مفيش حد تاني يفتح استثناء');
    const b = await readBody(req);
    try { return send(res, 200, grant(u, p[1], b.reason)), true; }
    catch (e) { throw bad(String((e && e.message) || 'تعذر تسجيل الاستثناء')); }
  }
  if (p[0] === 'pod-audit' && method === 'GET') {   // قايمة واحدة لمحمد: النقلات المقفولة من غير أي إثبات تسليم
    if (!(M.FINANCE.includes(u.role) || require('./itperms').isOwner(u))) throw forbid('تقرير إثبات التسليم للمالية والإدارة');
    const rows = D.db.prepare("SELECT o.code,o.start_date,o.status,o.supplier_snap FROM operations o WHERE o.status='مقفلة مالياً' AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.entity='operations' AND a.ref_code=o.code AND a.kind LIKE 'إثبات تسليم%') ORDER BY o.start_date").all();
    return send(res, 200, { cutoff: cutoff(), count: rows.length, rows }), true;
  }
  if (p[0] === 'operations' && p[1] && p[2] === 'pod-code' && method === 'POST') {   // توليد كود ٤ أرقام للتسليم — التشغيل/المحاسبة بس، والسواق ما بيشوفهوش
    const o = K.computeAll().maps.ops.get(p[1]); if (!o) throw nf('العملية غير موجودة');
    if (!(M.FINANCE.includes(u.role) || M.entities.operations.update.includes(u.role))) throw forbid('كود التسليم لفريق التشغيل والمحاسبة');
    try { return send(res, 200, issueCode(u, p[1])), true; }
    catch (e) { throw bad(String((e && e.message) || 'تعذر توليد الكود')); }
  }
  if (p[0] === 'operations' && p[1] && p[2] === 'pod-alt' && method === 'POST') {   // إثبات بديل: توقيع العميل أو كود ٤ أرقام
    const o = K.computeAll().maps.ops.get(p[1]); if (!o) throw nf('العملية غير موجودة');
    const isDrv = u.role === 'driver';
    if (isDrv) { const dr = require('./driver'); if (typeof dr.ownsOp === 'function' && !dr.ownsOp(u, o)) throw forbid('الإثبات بيتسجل على رحلة السواق بس'); }
    else if (!M.entities.operations.update.includes(u.role)) throw forbid('الإثبات البديل للسواق المسؤول أو فريق التشغيل');
    const b = await readBody(req);
    try {
      const kd = String(b.kind || '');
      if (kd === 'code') return send(res, 200, verifyCode(u, p[1], b.payload)), true;
      return send(res, 200, addAlt(u, p[1], kd, b.payload)), true;
    } catch (e) { const x = bad(String((e && e.message) || 'تعذر تسجيل الإثبات البديل')); if (e && e.attempts_left != null) x.extra = { attempts_left: e.attempts_left }; throw x; }
  }
  return false;
}

// حارس القفل المالي — سطر واحد في server.js
function guardClose(ex, bad) {
  if (!hasProof(ex)) {
    if (inScope(ex)) throw bad('النقلة ' + ex.code + ' بعد تاريخ ' + cutoff() + ': مفيش قفل مالي من غير إثبات تسليم (صورة، أو توقيع العميل، أو كود ٤ أرقام). مفيش استثناء من القاعدة دي.');
    if (!exception(ex.code)) throw bad('النقلة ' + ex.code + ' قبل ' + cutoff() + ' ومفيش عليها إثبات تسليم. القفل محتاج قرار مكتوب من المالك على النقلة دي (شاشة استثناءات إثبات التسليم).');
  }
}

module.exports = { serve, guardClose, CUTOFF: CUTOFF_DEFAULT, cutoff, issueCode, verifyCode, ALT_KINDS, ALT_SIGN, ALT_CODE, ALT_PORTAL, ensure, inScope, alts, altRows, hasProof, label, exception, grant, addAlt, clientConfirm };
