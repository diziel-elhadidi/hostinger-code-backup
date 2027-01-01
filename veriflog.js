'use strict';
// ============================================================================
// veriflog.js — UJ-VR-10 (2026-12-20): سجل تحقق موحّد لكل حساب.
// المشكلة: حالة التحقق مبعترة — التليفون على users.phone_verified، والإيميل على
//   users.email_verified، والتحقق بخطوتين على totp_enabled، والمستندات على signups/docs.
//   مفيش مكان واحد يقول: الحساب ده اتحقق من إيه، إمتى، ومين، وليه اترفض.
// الحل: سجل ملحق (append-only) لكل حدث تحقق + قراءة موحّدة لأحدث حالة لكل نوع.
//   مفيش تعديل ولا حذف: أي تغيير = حدث جديد (زي سجل التدقيق).
//   GET  /api/verification/:userId           الحالة الموحّدة + الخط الزمني
//   GET  /api/verification/:userId/events    الأحداث بس (فلتر ?kind=)
//   POST /api/verification/:userId           { kind, status, ref?, note? }
//   POST /api/verification/backfill          يزرع الأحداث من المصادر الحالية (مرة واحدة)
// ============================================================================
const D = require('./db');

const KINDS = ['phone', 'email', 'identity', 'document', 'twofa', 'face', 'address'];
const STATUSES = ['pending', 'verified', 'rejected', 'expired', 'revoked'];
const KIND_AR = { phone: 'التليفون', email: 'الإيميل', identity: 'الهوية', document: 'المستندات', twofa: 'التحقق بخطوتين', face: 'بصمة الوش', address: 'العنوان' };
const STAFF = ['admin', 'executive', 'data', 'reviewer', 'operations', 'acc_mgr', 'hr'];
const WRITE = ['admin', 'executive', 'data', 'operations', 'hr'];

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };

D.db.exec(`CREATE TABLE IF NOT EXISTS verification_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  ref TEXT,
  note TEXT,
  at TEXT NOT NULL,
  by TEXT,
  source TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS verification_events_user ON verification_events(user_id, kind)');
D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS verification_events_ref ON verification_events(ref) WHERE ref IS NOT NULL');
// سجل ملحق: ممنوع التعديل والحذف (نفس قاعدة سجل التدقيق)
D.db.exec("CREATE TRIGGER IF NOT EXISTS verification_events_no_update BEFORE UPDATE ON verification_events BEGIN SELECT RAISE(ABORT, 'verification log is append-only'); END");
D.db.exec("CREATE TRIGGER IF NOT EXISTS verification_events_no_delete BEFORE DELETE ON verification_events BEGIN SELECT RAISE(ABORT, 'verification log is append-only'); END");

function log(userId, kind, status, o) {
  const uid = +userId;
  if (!Number.isFinite(uid) || uid <= 0) throw err('رقم الحساب غير صحيح');
  const k = String(kind || '');
  if (!KINDS.includes(k)) throw err('نوع تحقق غير معروف: ' + k + ' — المتاح: ' + KINDS.join(' · '));
  const s = String(status || '');
  if (!STATUSES.includes(s)) throw err('حالة تحقق غير معروفة: ' + s + ' — المتاح: ' + STATUSES.join(' · '));
  const opt = o || {};
  const ref = opt.ref ? String(opt.ref).slice(0, 200) : null;
  if (ref) { const ex = D.db.prepare('SELECT id FROM verification_events WHERE ref=?').get(ref); if (ex) return { skipped: true, id: ex.id, ref }; }
  const r = D.db.prepare('INSERT INTO verification_events(user_id,kind,status,ref,note,at,by,source) VALUES(?,?,?,?,?,?,?,?)')
    .run(uid, k, s, ref, opt.note ? String(opt.note).slice(0, 400) : null, opt.at || D.now(), (opt.by != null ? String(opt.by) : 'system'), opt.source || 'manual');
  try { D.audit(opt.by || 'system', 'verification_' + s, 'users', String(uid), { kind: k, ref }); } catch (e) { }
  return { id: Number(r.lastInsertRowid), user_id: uid, kind: k, status: s };
}

function events(userId, kind) {
  const rows = D.db.prepare('SELECT * FROM verification_events WHERE user_id=? ORDER BY id DESC').all(+userId);
  return kind ? rows.filter((r) => r.kind === kind) : rows;
}

// الحالة الموحّدة: أحدث حدث لكل نوع + ملخص
function state(userId) {
  const uid = +userId;
  const rows = events(uid);
  const latest = {};
  for (const r of rows) if (!latest[r.kind]) latest[r.kind] = r;   // الأحدث الأول
  const kinds = {};
  for (const k of KINDS) {
    const r = latest[k];
    kinds[k] = r ? { status: r.status, at: r.at, by: r.by, note: r.note || '', label: KIND_AR[k] } : { status: 'none', label: KIND_AR[k] };
  }
  const verified = KINDS.filter((k) => kinds[k].status === 'verified');
  const pending = KINDS.filter((k) => kinds[k].status === 'pending');
  return {
    user_id: uid, kinds,
    verified, pending,
    verified_count: verified.length,
    identity_ok: kinds.identity.status === 'verified',
    phone_ok: kinds.phone.status === 'verified',
    email_ok: kinds.email.status === 'verified',
    events: rows.length,
  };
}

// زرع الأحداث من المصادر الحالية (idempotent: المفتاح ref بيمنع التكرار)
function backfill(by) {
  let n = 0, skipped = 0;
  const add = (uid, kind, status, ref, note) => {
    const r = log(uid, kind, status, { ref, note, by: by || 'system', source: 'backfill' });
    if (r && r.skipped) skipped++; else n++;
  };
  try {
    const users = D.db.prepare('SELECT id, phone, phone_verified, email, email_verified, totp_enabled FROM users').all();
    for (const u of users) {
      if (u.phone) add(u.id, 'phone', u.phone_verified ? 'verified' : 'pending', 'users:' + u.id + ':phone', 'من حالة الحساب');
      if (u.email) add(u.id, 'email', u.email_verified ? 'verified' : 'pending', 'users:' + u.id + ':email', 'من حالة الحساب');
      if (u.totp_enabled) add(u.id, 'twofa', 'verified', 'users:' + u.id + ':twofa', 'التحقق بخطوتين مفعّل');
    }
  } catch (e) { }
  try {
    const sg = D.db.prepare('SELECT id, user_id, status FROM signups WHERE 1=1' + D.noTest('signups') + ' AND  user_id IS NOT NULL').all();
    for (const s of sg) {
      const st = /معتمد|مقبول|نشط/.test(String(s.status || '')) ? 'verified' : (/مرفوض|ملغى/.test(String(s.status || '')) ? 'rejected' : 'pending');
      add(s.user_id, 'identity', st, 'signups:' + s.id, 'طلب تسجيل ' + s.status);
    }
  } catch (e) { }
  return { added: n, skipped };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'verification') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'POST' && p[1] === 'backfill') {
    if (!['admin', 'executive'].includes(u.role)) throw forbid('زرع سجل التحقق للإدارة');
    send(ctx.res, 200, backfill(u.username)); return true;
  }
  if (!STAFF.includes(u.role)) throw forbid('سجل التحقق للموظفين');
  const uid = decodeURIComponent(p[1] || '');
  if (method === 'GET' && p[2] === 'events') { send(ctx.res, 200, { rows: events(+uid, ctx.url && ctx.url.searchParams.get('kind')) }); return true; }
  if (method === 'GET' && uid) { send(ctx.res, 200, state(+uid)); return true; }
  if (method === 'POST' && uid) {
    if (!WRITE.includes(u.role)) throw forbid('تسجيل حدث تحقق للإدارة والبيانات');
    const b = await readBody(ctx.req);
    send(ctx.res, 200, log(+uid, b.kind, b.status, { ref: b.ref, note: b.note, by: u.username, source: 'manual' })); return true;
  }
  return false;
}

module.exports = { log, state, events, backfill, route, KINDS, STATUSES, KIND_AR };
