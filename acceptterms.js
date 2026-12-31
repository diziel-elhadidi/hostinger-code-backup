'use strict';
// ============================================================================
// acceptterms.js — بند UJ-AQH-3 «شروط القبول لكل دور»
//   قبل كده كان فيه شروط عامة لأي حساب (إيميل · موبايل · كلمة سر · 2FA) ومفيش شروط مخصصة لكل دور.
//   هنا كل دور له شروطه: عميل · مورد/مالك · سائق · وكيل · موظف · شريك — وكل دور له نسخة شروط
//   (terms_version) لازم تتقبل وتتسجل باسم المستخدم ووقته، وأي رفع للنسخة بيرجّع الحساب «ناقص قبول».
//
//   GET  /api/accept-terms/roles                 الشروط المطلوبة لكل دور + النسخة الحالية
//   POST /api/accept-terms/check {role, data}    فحص بيانات قبل التسجيل (بدون كتابة)
//   POST /api/accept-terms {role, version}       تسجيل القبول للمستخدم الحالي
//   GET  /api/accept-terms/status                حالة قبول المستخدم الحالي
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings };
  try { ensure(); } catch (e) { console.error('acceptterms.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS terms_acceptance (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, role TEXT NOT NULL,
    version TEXT NOT NULL, at TEXT, ip TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_terms_acc_user ON terms_acceptance(username, role, version)');
}
const VERSION = '2026-12-31';
// شروط كل دور: base = الشروط العامة، extra = حقول إجبارية خاصة بالدور
const ROLES = {
  'عميل': { label: 'عميل', extra: ['client_class'], doc: 'شروط العميل: صحة البيانات · سداد في الميعاد · مسؤولية البضاعة' },
  'مورد': { label: 'مورد/مالك', extra: ['supplier_class', 'national_id'], doc: 'شروط المورد: ترخيص ساري · تأمين الشاحنة · التزام المواعيد' },
  'سائق': { label: 'سائق', extra: ['national_id', 'license_no'], doc: 'شروط السائق: رخصة سارية · إقرار العهدة · سلامة الطريق' },
  'وكيل': { label: 'وكيل', extra: ['agent_code'], doc: 'شروط الوكيل: عمولة معلنة · عدم تحصيل نقدي من العميل · سرية الأسعار' },
  'موظف': { label: 'موظف', extra: ['dept'], doc: 'شروط الموظف: سرية البيانات · استخدام النظام في العمل بس · إجراء الخروج' },
  'شريك': { label: 'شريك', extra: [], doc: 'شروط الشريك: حصة الأرباح · حدود الصلاحية · الخروج والإخطار' }
};
const BASE = ['email', 'phone', 'password', 'twofa'];
const EG_PHONE = /^(?:\+?20|0)?1[0125]\d{8}$/;

function roleTerms(role) {
  const r = ROLES[String(role || '').trim()];
  if (!r) { const e = new Error('دور غير معروف. الأدوار: ' + Object.keys(ROLES).join(' · ')); e.status = 400; throw e; }
  return { role: String(role).trim(), label: r.label, version: VERSION, base: BASE, extra: r.extra, doc: r.doc, required: BASE.concat(r.extra) };
}

function check(role, data) {
  data = data || {};
  const t = roleTerms(role);
  const missing = [];
  if (!String(data.email || '').includes('@')) missing.push({ field: 'email', msg: 'إيميل صحيح مطلوب' });
  if (!EG_PHONE.test(String(data.phone || '').replace(/[\s-]/g, ''))) missing.push({ field: 'phone', msg: 'موبايل مصري مطلوب (١١ رقم يبدأ ب 010/011/012/015)' });
  if (String(data.password || '').length < 8) missing.push({ field: 'password', msg: 'كلمة السر ٨ أحرف على الأقل' });
  if (data.twofa !== true) missing.push({ field: 'twofa', msg: 'التحقق بخطوتين مطلوب' });
  for (const k of t.extra) if (!String(data[k] || '').trim()) missing.push({ field: k, msg: 'مطلوب للدور «' + t.label + '»' });
  if (data.accepted !== true) missing.push({ field: 'accepted', msg: 'لازم يوافق على نص الشروط (نسخة ' + t.version + ')' });
  return { role: t.role, version: t.version, ok: missing.length === 0, missing };
}

function accept(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const t = roleTerms(input.role);
  const version = String(input.version || t.version).trim();
  if (version !== t.version) { const e = new Error('نسخة الشروط مختلفة عن المعروض (' + t.version + ') — اعرض النص المحدّث قبل القبول'); e.status = 409; throw e; }
  if (!user || !user.id) { const e = new Error('لازم تسجيل دخول لتسجيل القبول'); e.status = 401; throw e; }
  const at = (x.now && x.now()) || new Date().toISOString();
  const dup = x.db.prepare('SELECT id FROM terms_acceptance WHERE user_id=? AND role=? AND version=?').get(user.id, t.role, version);
  if (!dup) {
    x.db.prepare('INSERT INTO terms_acceptance(user_id,username,role,version,at,ip) VALUES(?,?,?,?,?,?)').run(user.id, String(user.username || ''), t.role, version, at, String(input.ip || ''));
    try { x.audit(user.username, 'terms_accepted', 'users', String(user.username || ''), { role: t.role, version }); } catch (e) { }
  }
  return { ok: true, role: t.role, version, at, already: !!dup };
}

function status(user) {
  const x = DB(); ensure();
  if (!user || !user.id) return { ok: false, error: 'لازم تسجيل دخول' };
  const role = String(user.role_label || user.party_kind || user.role || '').trim();
  const t = ROLES[role] ? roleTerms(role) : null;
  if (!t) return { ok: false, role, note: 'الدور مش من الأدوار المعلنة — مفيش شروط قبول مسجلة' };
  const row = x.db.prepare('SELECT version, at FROM terms_acceptance WHERE user_id=? AND role=? ORDER BY id DESC LIMIT 1').get(user.id, t.role);
  return { ok: !!row && row.version === t.version, role: t.role, required_version: t.version, accepted_version: row ? row.version : null, accepted_at: row ? row.at : null, stale: !!row && row.version !== t.version };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, nf } = ctx;
  if (!p || p[0] !== 'accept-terms') return false;
  if (method === 'GET' && p[1] === 'roles') return send(res, 200, { version: VERSION, roles: Object.keys(ROLES).map(r => roleTerms(r)) }), true;
  if (method === 'POST' && p[1] === 'check') { const b = await readBody(req); return send(res, 200, check(b.role, b.data)), true; }
  if (method === 'POST' && !p[1]) { const b = await readBody(req); return send(res, 200, accept(b, u)), true; }
  if (method === 'GET' && p[1] === 'status') return send(res, 200, status(u)), true;
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, check, accept, status, roleTerms, ROLES, BASE, VERSION };
