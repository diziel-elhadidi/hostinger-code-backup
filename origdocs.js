'use strict';
// ============================================================================
// origdocs.js — المستندات الأصلية (قرار محمد ١٩ ديسمبر ٢٠٢٦، عبر main)
// ١) نوع الشحن: كوريير بعقد · بريد · صورة وواتساب وتوقيع إلكتروني.
// ٢) رقم إرسالية.
// ٣) مين مسؤول عن الأصل من التسليم لحد الاستلام (سلسلة حيازة باسم ووقت).
// ٤) بند «رسوم المستندات» في فاتورة العميل — بيتحول عليه تلقائيًا لو الشحن كوريير/بريد.
// ============================================================================
const D = require('./db');
const AL = require('./actionlog');

const METHODS = ['كوريير بعقد', 'بريد', 'صورة وواتساب وتوقيع إلكتروني'];
const PHYSICAL = ['كوريير بعقد', 'بريد'];
const STATES = ['مع السائق', 'اتسلمت للتشغيل', 'اتشحنت', 'اتستلمت', 'مقفولة'];

let ready = false;
function ensure() {
  if (ready) return;
  const cols = [['odocs_method', 'TEXT'], ['odocs_ref', 'TEXT'], ['odocs_holder', 'TEXT'], ['odocs_state', 'TEXT'], ['odocs_at', 'TEXT'], ['odocs_history', 'TEXT'], ['c_docs_fee', 'REAL']];
  try { const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name)); for (const [c, t] of cols) if (!have.has(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t); } catch (e) {}
  ready = true;
}
const N = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const err = (s, m) => { const e = new Error(m); e.status = s; return e; };
const opRow = (c) => { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(c || '')); } catch (e) { return null; } };
const parse = (v) => { try { return v ? JSON.parse(v) : []; } catch (e) { return []; } };

// دالة نقية: هل النوع ده أصلي ورقي (عليه رسوم شحن) ولا رقمي؟
function isPhysical(method) { return PHYSICAL.indexOf(String(method || '')) >= 0; }
// الرسوم: من الإعدادات — والرقمي مفيش عليه رسوم
function feeFor(method, S) {
  if (!isPhysical(method)) return 0;
  const st = S || (D.getSettings() || {});
  const raw = st.docs_courier_fee != null ? st.docs_courier_fee : st.unload_papers_courier_cost;
  return round2(Number(String(raw == null ? 0 : raw).replace(/[^0-9.]/g, '')) || 0);
}
// مين مسؤول دلوقتي: لازم اسم — والانتقال لازم يكون لمرحلة معروفة
function validate({ method, ref, holder, state }) {
  if (method != null && METHODS.indexOf(String(method)) < 0) throw err(400, 'نوع الشحن لازم واحد من: ' + METHODS.join(' · '));
  if (state != null && STATES.indexOf(String(state)) < 0) throw err(400, 'حالة المستند لازم واحدة من: ' + STATES.join(' · '));
  const m = String(method || '');
  if (isPhysical(m) && !String(ref || '').trim()) throw err(400, 'رقم الإرسالية إجباري مع الكوريير أو البريد');
  // UJ-PAY-04-1 (٢٥ ديسمبر ٢٠٢٦): المستند الورقي لازم يبقى معروف مين استلمه — مش رقم إرسالية بس.
  //   الرقمي (صورة وواتساب وتوقيع إلكتروني) مالوش حيازة فيزيائية، فمش بيتطلب مسؤول.
  if (isPhysical(m) && !String(holder == null ? '' : holder).trim()) throw err(400, 'المستند ورقي — لازم اسم اللي استلمه (المسؤول عن المستند)');
  if (holder != null && String(holder).trim().length < 3) throw err(400, 'اكتب اسم المسؤول عن المستند (٣ حروف على الأقل)');
  return true;
}
function view(code) {
  ensure();
  const o = opRow(code); if (!o) throw err(404, 'النقلة غير موجودة');
  return { op: o.code, method: o.odocs_method || null, ref: o.odocs_ref || null, holder: o.odocs_holder || null, state: o.odocs_state || null, at: o.odocs_at || null, fee: round2(N(o.c_docs_fee)), physical: isPhysical(o.odocs_method), history: parse(o.odocs_history) };
}
function setDoc({ code, method, ref, holder, state, note, user, ip }) {
  ensure();
  const o = opRow(code); if (!o) throw err(404, 'النقلة غير موجودة');
  const m = method == null ? o.odocs_method : String(method);
  const rf = ref == null ? o.odocs_ref : String(ref).trim();
  const hd = holder == null ? o.odocs_holder : String(holder).trim();
  const st = state == null ? (o.odocs_state || (isPhysical(m) ? 'مع السائق' : 'مقفولة')) : String(state);
  validate({ method: m, ref: rf, holder: hd, state: st });
  const hist = parse(o.odocs_history);
  const fee = isPhysical(m) ? (N(o.c_docs_fee) > 0 ? round2(N(o.c_docs_fee)) : feeFor(m)) : 0;
  hist.push({ at: now(), method: m, ref: rf || null, holder: hd || null, state: st, note: String(note || '').trim().slice(0, 300) || null, by: String((user && user.username) || '') });
  D.db.prepare('UPDATE operations SET odocs_method=?, odocs_ref=?, odocs_holder=?, odocs_state=?, odocs_at=?, odocs_history=?, c_docs_fee=? WHERE code=?')
    .run(m || null, rf || null, hd || null, st || null, now(), JSON.stringify(hist), fee, o.code);
  try { AL.log({ surface: 'api', role: user && user.role, ip: ip || '-', action: 'odocs_set', entity: 'operations', entity_id: o.code, before: null, after: { method: m, ref: rf, holder: hd, state: st, fee: fee }, detail: 'مستندات أصلية: ' + (m || '') + ' — ' + (st || ''), username: user && user.username }); } catch (e) {}
  try { D.audit(user && user.username, 'odocs_set', 'operations', o.code, { method: m, ref: rf, holder: hd, state: st, fee: fee }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return view(o.code);
}
// نسخ نوع الشحن/الرسوم من الطلب على النقلة أول ما تتفتح
function fromOffer(opCode, offer) {
  ensure();
  if (!offer) return null;
  const method = offer.unload_papers === 'أوراق ورقية' ? 'كوريير بعقد' : offer.unload_papers ? 'صورة وواتساب وتوقيع إلكتروني' : null;
  if (!method) return null;
  const fee = isPhysical(method) ? round2(N(offer.unload_papers_cost) || feeFor(method)) : 0;
  try { D.db.prepare('UPDATE operations SET odocs_method=COALESCE(odocs_method,?), c_docs_fee=COALESCE(c_docs_fee,?) WHERE code=?').run(method, fee, String(opCode)); } catch (e) {}
  return { method: method, fee: fee };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  ensure();
  const ip = (req.socket && req.socket.remoteAddress) || null;
  const wrap = (fn) => { try { return fn(); } catch (e) { if (e.status === 404) throw nf(e.message); if (e.status === 403) throw forbid(e.message); throw bad(e.message); } };
  if (p[0] === 'ops' && p[1] && p[2] === 'odocs') {
    if (method === 'GET') return send(res, 200, wrap(() => view(p[1]))), true;
    const b = (await readBody(req, 4000)) || {};
    return send(res, 200, wrap(() => setDoc({ code: p[1], method: b.method, ref: b.ref, holder: b.holder, state: b.state, note: b.note, user: u, ip }))), true;
  }
  return false;
}

module.exports = { ensure, route, view, setDoc, fromOffer, feeFor, isPhysical, validate, METHODS, STATES };
