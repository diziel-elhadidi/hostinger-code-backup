'use strict';
// insnotice.js — INSURER-NOTICE-GATE (بند DEF-044 · P02-DEF-09)
// المشكلة اللي البند بيوصفها: مفيش أي مسار بيبلّغ شركة التأمين عن الرحلة، ومفيش بوابة بتمنع إصدار
// بوليصة على شحنة عليها تأمين من غير إخطار مسجّل. البوابة القديمة اللي كانت بتمنع بسبب رقم وثيقة
// الناقل اتشالت بقرار (INS-POLICY-OPTIONAL) — دي بوابة تانية: **الإخطار**، مش رقم الوثيقة.
// الوضع من warngate('insurer_notice') — الافتراضي block زي باقي البوابات.
const D = require('./db');
const err = (status, msg, code) => { const e = new Error(msg); e.status = status; if (code) e.code = code; return e; };
let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS insurer_notices(
    id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, insurer TEXT, policy_no TEXT,
    cargo_value REAL, note TEXT, status TEXT NOT NULL DEFAULT 'مُخطَر',
    at TEXT NOT NULL, by TEXT, created_at TEXT, is_test INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS insurer_notices_op ON insurer_notices(op);`);
  ready = true;
}
const opRow = (code) => { try { return D.getRow('operations', String(code || '').trim()); } catch (e) { return null; } };
// الشحنة عليها تأمين معلن؟ — **بس لما وحدة التأمين مفعّلة**.
// قرار main ٣١ ديسمبر: `ins_price` بيتحسب احتياطي على النقلات في موديل الفلوس، فلو البوابة اشتغلت
// بمجرد وجود الرقم هتمنع كل بوليصة على برود لحد ما حد يسجل إخطار = وقف تشغيل.
// المفتاح: `insurance_premium` = on (نفس مفتاح pricelayer.insuranceOn).
function insured(o) {
  if (!o) return false;
  let on = false;
  try { on = require('./pricelayer').insuranceOn(); } catch (e) { on = false; }
  if (!on) return false;
  const p = Number(o.ins_price) || 0;
  return p > 0 || !!String(o.ins_company || '').trim();
}
function latest(op) { ensure(); try { return D.db.prepare('SELECT * FROM insurer_notices WHERE op=? ORDER BY id DESC LIMIT 1').get(String(op)); } catch (e) { return null; } }
// البوابة: شحنة مؤمّنة من غير إخطار مسجّل = مش جاهزة للإصدار
function check(op) {
  const o = opRow(op); if (!o) return { ok: false, why: 'النقلة غير موجودة' };
  if (!insured(o)) return { ok: true, skipped: 'no_insurance' };
  // DEF-266 (٣١ ديسمبر ٢٠٢٦): قيمة البضاعة المعلنة — مفيش بند بيقراها ولا بيتحقق منها.
  // التأمين بيدفع على القيمة المعلنة، فشحنة مؤمّنة بقيمة صفر = تعويض صفر لو حصلت كارثة.
  const _cv = Number(o.cargo_value) > 0 ? Number(o.cargo_value) : Number((() => { try { const of = o.offer ? D.getRow('offers', String(o.offer)) : null; return of && of.cargo_value; } catch (e) { return 0; } })()) || 0;
  if (!(_cv > 0)) return { ok: false, code: 'CARGO_VALUE_REQUIRED', why: 'قيمة البضاعة المعلنة مطلوبة على الشحنة المؤمّنة (cargo_value) — التأمين بيتحسب عليها. سجّلها قبل الإخطار/إصدار البوليصة.' };
  const n = latest(op);
  if (!n) return { ok: false, code: 'INSURER_NOTICE_REQUIRED', why: 'الشحنة عليها تأمين (' + (Number(o.ins_price) > 0 ? o.ins_price + ' ' + (o.c_cur || 'EGP') : '') + (o.ins_company ? ' — ' + o.ins_company : '') + ') ومفيش إخطار مسجّل لشركة التأمين. سجّل الإخطار الأول (رقم الوثيقة وملاحظة) قبل إصدار البوليصة.' };
  if (String(n.status || '') !== 'مُخطَر') return { ok: false, code: 'INSURER_NOTICE_NOT_ACTIVE', why: 'آخر إخطار لشركة التأمين حالته «' + n.status + '» — لازم إخطار ساري.' };
  return { ok: true, notice: n };
}
function notice(op, u, b) {
  ensure();
  const code = String(op || '').trim(); const o = opRow(code); if (!o) throw err(404, 'النقلة غير موجودة');
  const insurer = String((b && (b.insurer || b.ins_company)) || o.ins_company || '').trim();
  const policy = String((b && (b.policy_no || b.policy)) || o.ins_policy_no || '').trim();
  const note = String((b && b.note) || '').trim();
  if (!insurer) throw err(400, 'اسم شركة التأمين مطلوب على الإخطار (أو سجّلها على النقلة الأول).');
  if (!policy) throw err(400, 'رقم وثيقة التأمين مطلوب على الإخطار.');
  if (note.length < 5) throw err(400, 'ملاحظة الإخطار مطلوبة (٥ حروف على الأقل) — اكتب محتوى الإخطار.');
  const who = String((u && (u.username || u.name)) || 'system');
  const at = D.now();
  const id = Number(D.db.prepare('INSERT INTO insurer_notices(op,insurer,policy_no,cargo_value,note,status,at,by,created_at,is_test) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(code, insurer, policy, Number(o.cargo_value) || null, note.slice(0, 300), 'مُخطَر', at, who, at, Number(o.is_test) || 0).lastInsertRowid);
  try { D.audit(who, 'insurer_notice', 'operations', code, { insurer, policy_no: policy, note: note.slice(0, 300) }); } catch (e) {}
  try { const ids = [].concat(require('./notify').party(String((b && b.insurer_party) || '') || '') || []); if (ids.length) require('./notify').safe(() => require('./notify').notify(ids, { title: 'إخطار رحلة مؤمّنة', body: 'النقلة ' + code + ' — ' + insurer + ' · وثيقة ' + policy, url: '/staff/#/operations/' + code, tag: 'insnotice-' + code, type: 'trip' })); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id, op: code, insurer, policy_no: policy, status: 'مُخطَر', at };
}
// قايمة «التأمينات»: كل نقلة عليها تأمين — القيمة المعلنة وحالة الإخطار (لشاشة التأمينات)
function declaredList(limit) {
  ensure();
  const lim = Math.min(500, Math.max(1, +(limit || 200)));
  const rows = D.db.prepare("SELECT code, offer, ins_price, ins_company, cargo_value, c_cur, status, is_test FROM operations WHERE COALESCE(ins_price,0) > 0 ORDER BY rowid DESC LIMIT " + lim).all().map((o) => { if (!(Number(o.cargo_value) > 0) && o.offer) { try { const of = D.getRow('offers', String(o.offer)); if (of && Number(of.cargo_value) > 0) o.cargo_value = of.cargo_value; } catch (e) {} } return o; });
  return rows.map((o) => { const n = latest(o.code); return Object.assign({}, o, { declared: Number(o.cargo_value) > 0, missing: Number(o.cargo_value) > 0 ? null : 'قيمة البضاعة المعلنة', noticed: !!n, notice_at: n ? n.at : null, notice_by: n ? n.by : null }); });
}
async function route({ req, res, p, method, u, send, readBody, forbid, nf }) {
  if (p[0] === 'insurance' && p[1] === 'declared' && method === 'GET') {
    if (!u || !['admin', 'executive', 'operations', 'ops_mgr', 'accountant'].includes(String(u.role || ''))) throw forbid('شاشة التأمينات للتشغيل أو الحسابات أو الإدارة.');
    const rows = declaredList(0);
    return send(res, 200, { ok: true, count: rows.length, missing: rows.filter((r) => !r.declared).length, rows }), true;
  }
  if (p[0] === 'operations' && p[1] && p[2] === 'insurer-notice') {
    if (method === 'GET') { ensure(); const rows = D.db.prepare('SELECT * FROM insurer_notices WHERE op=? ORDER BY id DESC').all(String(p[1])); return send(res, 200, { ok: true, count: rows.length, rows }), true; }
    if (method !== 'POST') return false;
    if (!u || !['admin', 'executive', 'operations', 'ops_mgr', 'accountant'].includes(String(u.role || ''))) throw forbid('إخطار شركة التأمين للتشغيل أو الحسابات أو الإدارة.');
    const b = (await readBody(req)) || {};
    return send(res, 200, notice(p[1], u, b)), true;
  }
  return false;
}
module.exports = { ensure, check, notice, latest, insured, declaredList, route };
