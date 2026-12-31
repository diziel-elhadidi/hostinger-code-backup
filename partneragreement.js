'use strict';
// ============================================================================
// partneragreement.js — بند UJ-PTN-2 «الاتفاقية وشروطها»
//   قوالب العقود كانت موجودة، والناقص اتفاقية الشريك بشروطها الخاصة:
//   نص بنود بنسخة (version) · فتح اتفاقية لوكيل · قبول موثّق (مستخدم + وقت + IP) ·
//   وحالة بتقول هل الوكيل مقبل النسخة الحالية ولا شروطته قديمة.
//
//   GET  /api/partner-agreement/terms            النص الحالي (بنود + نسخة)
//   POST /api/partner-agreement/open {agent}     فتح اتفاقية (مسودة) لوكيل
//   POST /api/partner-agreement/:id/accept       قبول الوكيل للنسخة الحالية
//   GET  /api/partner-agreement/status?agent=    حالة الاتفاقية للوكيل
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit };
  try { ensure(); } catch (e) { console.error('partneragreement.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS partner_agreements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, version TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'مسودة', opened_by TEXT, opened_at TEXT,
    accepted_by TEXT, accepted_at TEXT, accepted_ip TEXT, note TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_pagree_agent ON partner_agreements(agent, version)');
}
const VERSION = '2026-12-31';
const CLAUSES = [
  { n: 1, title: 'صفة الوكيل', text: 'الوكيل بيسوّق خدمات النقل باسم ديزل ومش بيمثلها في التزام قانوني من غير موافقة مكتوبة.' },
  { n: 2, title: 'العمولة', text: 'عمولة الوكيل بتتحدد في النظام وبتظهر على كل طلب قبل التسعير، ومفيش عمولة خارج النظام.' },
  { n: 3, title: 'التحصيل', text: 'الوكيل ما بيحصّلش نقدي من العميل نيابة عن ديزل — التحصيل على حسابات ديزل بس.' },
  { n: 4, title: 'سرية الأسعار', text: 'أسعار الملاك والموردين سرية، وأي إفصاح عنها للعميل إنهاء فوري للاتفاقية.' },
  { n: 5, title: 'البيانات', text: 'بيانات العملاء ملك ديزل، والوكيل بيستخدمها في متابعة طلباته بس.' },
  { n: 6, title: 'الإنهاء', text: 'أي طرف بينهي بإخطار مكتوب ٣٠ يوم، والعمولات المستحقة قبل الإنهاء بتتصفّى.' }
];

function terms(version) {
  const v = String(version || VERSION);
  if (v !== VERSION) { const e = new Error('نسخة الاتفاقية غير متاحة: ' + v + ' — المتاح ' + VERSION); e.status = 404; throw e; }
  return { version: VERSION, clauses: CLAUSES };
}

function openAgreement(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const agent = String(input.agent || '').trim();
  if (!agent) { const e = new Error('الوكيل مطلوب'); e.status = 400; throw e; }
  const at = (x.now && x.now()) || new Date().toISOString();
  const exists = x.db.prepare('SELECT * FROM partner_agreements WHERE agent=? AND version=?').get(agent, VERSION);
  if (exists) return get(exists.id);
  const id = x.db.prepare('INSERT INTO partner_agreements(agent,version,status,opened_by,opened_at,note) VALUES(?,?,?,?,?,?)')
    .run(agent, VERSION, 'مسودة', String((user && (user.username || user.name)) || 'system'), at, input.note ? String(input.note) : null).lastInsertRowid;
  try { x.audit(String((user && user.username) || 'system'), 'partner_agreement_open', 'agents', agent, { version: VERSION }); } catch (e) { }
  return get(id);
}

function get(id) {
  const x = DB(); ensure();
  const r = x.db.prepare('SELECT * FROM partner_agreements WHERE id=?').get(Number(id));
  if (!r) { const e = new Error('الاتفاقية غير موجودة'); e.status = 404; throw e; }
  return r;
}

function accept(id, user, ip) {
  const x = DB(); ensure();
  const r = get(id);
  if (!user || !user.username) { const e = new Error('لازم تسجيل دخول الوكيل'); e.status = 401; throw e; }
  if (r.status === 'مقبولة') { const e = new Error('الاتفاقية مقبولة بالفعل (' + r.accepted_at + ')'); e.status = 409; throw e; }
  if (r.status === 'ملغاة') { const e = new Error('الاتفاقية ملغاة — افتح اتفاقية جديدة'); e.status = 409; throw e; }
  if (r.version !== VERSION) { const e = new Error('النسخة اتغيرت (' + VERSION + ') — افتح الاتفاقية من جديد'); e.status = 409; throw e; }
  const at = (x.now && x.now()) || new Date().toISOString();
  x.db.prepare("UPDATE partner_agreements SET status='مقبولة', accepted_by=?, accepted_at=?, accepted_ip=? WHERE id=?").run(String(user.username), at, String(ip || ''), r.id);
  try { x.audit(String(user.username), 'partner_agreement_accept', 'agents', r.agent, { version: r.version, ip: String(ip || '') }); } catch (e) { }
  return get(r.id);
}

function status(agent) {
  const x = DB(); ensure();
  const a = String(agent || '').trim();
  if (!a) { const e = new Error('الوكيل مطلوب'); e.status = 400; throw e; }
  const r = x.db.prepare('SELECT * FROM partner_agreements WHERE agent=? ORDER BY id DESC LIMIT 1').get(a);
  return {
    agent: a, required_version: VERSION,
    has_agreement: !!r,
    accepted: !!r && r.status === 'مقبولة' && r.version === VERSION,
    stale: !!r && r.version !== VERSION,
    agreement: r || null
  };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'partner-agreement') return false;
  const role = String((u && u.role) || '');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && p[1] === 'terms') return send(res, 200, terms(url.searchParams.get('version'))), true;
  if (method === 'GET' && p[1] === 'status') return send(res, 200, status(url.searchParams.get('agent'))), true;
  if (method === 'POST' && p[1] === 'open') {
    if (!['admin', 'executive', 'agent_mgr', 'sales_mgr', 'ops_mgr'].includes(role)) throw forbid('فتح اتفاقية وكيل للإدارة');
    const b = await readBody(req); return send(res, 200, openAgreement(b, u)), true;
  }
  if (method === 'POST' && p[2] === 'accept') {
    return send(res, 200, accept(p[1], u, (req.socket && req.socket.remoteAddress) || '')), true;
  }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, terms, openAgreement, accept, status, get, CLAUSES, VERSION };
