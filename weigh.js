'use strict';
// weigh.js — الميزان هو الحكم (2026-12-15، قرار محمد):
// • الوزن المعتمد = مجموع net لكل الأجزاء (side=load / side=unload) — مش آخر جزء.
// • وزن التحميل لازم يكون بعد أو يساوي load_done من العطلة.
// • الحد القانوني بيتقارن بمجموع التحميل، والفرق = unload − load.
// • العميل يقدر يقترح وزن تاني (بتذكرة) → السواق يقبل/يرفض. الرفض = الوزن الأصلي هو المعتمد.
const D = require('./db');
const AL = require('./actionlog');

let ready = false;
function ensure() {
  if (ready) return;
  const cols = [['scale_ticket_no', 'TEXT'], ['scale_at', 'TEXT'], ['scale_place', 'TEXT'], ['scale_photo', 'TEXT'],
    ['scale_proposed_net_kg', 'REAL'], ['scale_proposed_by', 'TEXT'], ['scale_proposed_reason', 'TEXT'], ['scale_proposed_photo', 'TEXT'],
    ['scale_dispute_state', 'TEXT'], ['scale_driver_note', 'TEXT'], ['scale_driver_at', 'TEXT'], ['scale_driver_by', 'TEXT']];
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(weigh_tickets)').all().map((r) => r.name));
    for (const [c, t] of cols) if (!have.has(c)) D.db.exec('ALTER TABLE weigh_tickets ADD COLUMN ' + c + ' ' + t);
  } catch (e) {}
  ready = true;
}
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : null; };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const SIDES = { load: 'تحميل', unload: 'تفريغ' };

function opOf(code) { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')); } catch (e) { return null; } }
function ticketOf(opCode) {
  ensure();
  try { return D.db.prepare('SELECT * FROM weigh_tickets WHERE operation=? ORDER BY id DESC LIMIT 1').get(String(opCode)) || null; } catch (e) { return null; }
}
function partsOf(opCode, side) {
  try { return D.db.prepare('SELECT * FROM weigh_parts WHERE operation=?' + (side ? ' AND side=?' : '') + ' ORDER BY side, seq, id').all(...(side ? [String(opCode), String(side)] : [String(opCode)])); } catch (e) { return []; }
}
// الوزن المعتمد = مجموع الأجزاء (قرار محمد 2026-12-15)
function totals(opCode) {
  const parts = partsOf(opCode);
  const sum = (side) => r2(parts.filter((p) => String(p.side) === side).reduce((a, p) => a + (Number(p.net) || 0), 0));
  const load = sum('load'), unload = sum('unload');
  return { load_kg: load, unload_kg: unload, diff_kg: r2(unload - load), parts: parts.length, load_parts: parts.filter((p) => p.side === 'load').length, unload_parts: parts.filter((p) => p.side === 'unload').length };
}
function ensureTicket(opCode) {
  ensure();
  const t = ticketOf(opCode);
  if (t) return t;
  const o = opOf(opCode); if (!o) return null;
  let client = null;
  try { const K = require('./compute'); const c = K.computeAll(); const x = c.maps.ops.get(String(o.code)); client = x ? String(x.client || '') : null; } catch (e) { client = null; }
  D.db.prepare('INSERT INTO weigh_tickets(operation,offer,client,driver,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
    .run(o.code, o.offer || null, client, o.driver || null, 'open', now(), now());
  return ticketOf(opCode);
}
function syncTicket(opCode) {
  ensure();
  const t = ensureTicket(opCode); if (!t) return null;
  const s = totals(opCode);
  D.db.prepare('UPDATE weigh_tickets SET load_weight=?, unload_weight=?, weight_diff=?, updated_at=? WHERE id=?').run(s.load_kg || null, s.unload_kg || null, (s.load_kg || s.unload_kg) ? s.diff_kg : null, now(), t.id);
  try { D.bump(); } catch (e) {}
  return Object.assign({}, ticketOf(opCode), { totals: s });
}

// وقت الوزن لازم بعد خلاص التحميل من العطلة
function loadDoneAt(op) {
  try { const d = op && op.dwell_json ? JSON.parse(op.dwell_json) : null; const m = d && d.marks && d.marks.load_done; return m ? m.at : null; } catch (e) { return null; }
}
function checkTiming(op, side, at) {
  if (String(side) !== 'load') return { ok: true };
  const done = loadDoneAt(op);
  if (!done) return { ok: true, warn: 'مفيش علامة «خلصت التحميل» على النقلة، فالوقت مش متأكد.' };
  if (Date.parse(at) < Date.parse(done)) {
    const e = new Error('وزن التحميل مسجّل قبل ما التحميل يخلص (خلاص التحميل ' + done + '، الوزن ' + at + '). سجّل خلاص التحميل من شاشة العطلة، وبعدها سجّل الوزن.');
    e.status = 400; e.en = 'The load weight is recorded before loading finished (load done ' + done + ', weight ' + at + '). Mark loading done on the dwell screen first, then record the weight.'; throw e;
  }
  return { ok: true };
}

function addPart({ op: opCode, side, gross, tare, photo, at, by }) {
  ensure();
  const o = opOf(opCode); if (!o) { const e = new Error('النقلة غير موجودة. راجع كود النقلة وابعت تاني.'); e.status = 404; throw e; }
  const sd = String(side || '');
  if (!SIDES[sd]) { const e = Object.assign(new Error('الجانب لازم load (تحميل) أو unload (تفريغ) — عدّله وابعت تاني.'), { en: 'side must be load or unload — fix it and send again.' }); e.status = 400; throw e; }
  const g = num(gross), tr = num(tare);
  if (!(g > 0)) { const e = Object.assign(new Error('اكتب القائم بالكيلوجرام (gross) — رقم أكبر من صفر.'), { en: 'Enter the gross weight in kg (a number above zero).' }); e.status = 400; throw e; }
  if (tr == null || tr < 0) { const e = Object.assign(new Error('اكتب الفارغ بالكيلوجرام (tare) — صفر لو مش معروف.'), { en: 'Enter the tare weight in kg (zero if unknown).' }); e.status = 400; throw e; }
  if (!(g > tr)) { const e = Object.assign(new Error('القائم لازم يكون أكبر من الفارغ — راجع أرقام التذكرة.'), { en: 'Gross must be greater than tare — check the ticket numbers.' }); e.status = 400; throw e; }
  const when = at ? new Date(String(at)) : new Date();
  if (isNaN(when.getTime())) { const e = Object.assign(new Error('وقت الوزن غير مقروء — ابعته بصيغة ISO 8601.'), { en: 'The weighing time is unreadable — send it in ISO 8601.' }); e.status = 400; throw e; }
  const atIso = when.toISOString().replace(/\.\d+Z$/, 'Z');
  const tm = checkTiming(o, sd, atIso);
  const seq = partsOf(opCode, sd).length + 1;
  const net = r2(g - tr);
  const id = Number(D.db.prepare('INSERT INTO weigh_parts(operation,side,seq,gross,tare,net,photo,at,by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(o.code, sd, seq, g, tr, net, photo || null, atIso, by, now()).lastInsertRowid);
  const t = syncTicket(o.code);
  try { AL.log({ surface: 'api', role: 'driver', ip: '-', action: 'weigh_part_add', entity: 'weigh_parts', entity_id: String(id), before: null, after: { op: o.code, side: sd, seq, gross: g, tare: tr, net, at: atIso }, detail: 'جزء وزن ' + SIDES[sd] + ' #' + seq, username: by, request_id: 'weigh-' + o.code + '-' + sd + '-' + seq }); } catch (e) {}
  try { require('./chat').sys(o.code, 'اتسجل وزن ' + SIDES[sd] + ' #' + seq + ': صافي ' + r2(net / 1000) + ' طن. إجمالي ' + SIDES[sd] + ' بقى ' + r2((sd === 'load' ? totals(o.code).load_kg : totals(o.code).unload_kg) / 1000) + ' طن. الخطوة الجاية: ' + (sd === 'load' ? 'كمّل باقي أجزاء التحميل أو سجّل التفريغ لما توصل.' : 'راجع فرق الوزن واقفل النقلة من شاشة التشغيل.')); } catch (e) {}
  return { ok: true, part_id: id, side: sd, seq, net_kg: net, totals: totals(o.code), warn: tm.warn || null, ticket: t };
}

// الحد القانوني: مقارنة بمجموع التحميل
function limitCheck(opCode) {
  const o = opOf(opCode); if (!o) return null;
  const t = totals(opCode);
  const loadKg = t.load_kg; if (!(loadKg > 0)) return { ok: true, why: 'مفيش وزن تحميل مسجّل لسه.' };
  const S = D.getSettings() || {};
  const M = require('./meta');
  // 2026-12-15: الحد من رخصة العربية نفسها الأول (gross − empty)، ونوع العربية بديل
  let allowedKg = null, basisSrc = null;
  try {
    const tr = D.db.prepare("SELECT code,gross_kg,empty_kg,type FROM trucks WHERE code=?").get(String(o.truck || ""));
    if (tr && Number(tr.gross_kg) > 0 && Number(tr.empty_kg) > 0) { allowedKg = Math.round(Number(tr.gross_kg) - Number(tr.empty_kg)); basisSrc = "truck_license"; }
  } catch (e) {}
  if (!allowedKg) {
    const specs = M.truckSpecs(S.lists);
    const sp = specs[String(o.truck_type || "").trim()] || null;
    if (sp && Number(sp.max_load_kg) > 0) { allowedKg = Number(sp.max_load_kg); basisSrc = "truck_type_spec"; }
  }
  if (!allowedKg) return { ok: true, why: "مفيش حد قانوني للعربية دي (لا رخصة فيها gross/empty ولا نوع معروف). كمّل بيانات العربية من «أسطولي» عشان المقارنة تشتغل." };
  const tolPct = Number(S.load_tolerance_pct == null ? 30 : S.load_tolerance_pct);
  const freePct = Number(S.load_free_pct == null ? 5 : S.load_free_pct);
  const feePerTon = Number(S.load_over_fee_egp == null ? 35 : S.load_over_fee_egp);
  const overKg = r2(loadKg - allowedKg);
  const overPct = Math.round((overKg / allowedKg) * 10000) / 100;
  const maxKg = Math.round(allowedKg * (1 + tolPct / 100));
  const overTons = r2(overKg / 1000);
  const freeTons = r2(allowedKg * freePct / 100 / 1000);
  const paidTons = overKg > 0 ? r2(Math.max(0, overTons - freeTons)) : 0;
  const fee = r2(paidTons * feePerTon);
  let message = null;
  if (overKg > 0) {
    message = 'الوزن ' + r2(loadKg / 1000) + ' طن والحد ' + r2(allowedKg / 1000) + ' — زيادة ' + overPct + '%.' +
      (overPct > tolPct ? ' فوق الحد المسموح (' + tolPct + '%). قلّل الحمولة أو قسّمها على عربية تانية.' : ' المستحق ' + feePerTon + ' جنيه × ' + paidTons + ' طن = ' + fee + ' جنيه. ادفع الفرق أو قلّل الحمولة.');
  }
  return { ok: !(overKg > 0), basis: 'weigh_parts_sum', allowed_basis: basisSrc, load_kg: loadKg, allowed_kg: allowedKg, max_allowed_kg: maxKg, over_kg: overKg, over_pct: overPct, over_tons: overTons, free_tons: freeTons, paid_tons: paidTons, fee_egp: fee, fee_per_ton: feePerTon, tolerance_pct: tolPct, message };
}

// اقتراح العميل لوزن تاني
function propose({ op: opCode, net_kg, reason, photo, user }) {
  ensure();
  const o = opOf(opCode); if (!o) { const e = Object.assign(new Error('النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وابعت تاني.'), { en: 'Trip not found. Check the trip code in My Trips and send again.' }); e.status = 404; throw e; }
  const t = ensureTicket(opCode); if (!t) { const e = new Error('مفيش تذكرة ميزان على النقلة دي لسه. سجّل الوزن الأول من تطبيق السواق، وبعدها اقترح التعديل.'); e.status = 409; throw e; }
  const kg = num(net_kg);
  if (!(kg > 0)) { const e = Object.assign(new Error('اكتب الوزن المقترح بالكيلوجرام (scale_proposed_net_kg) — رقم أكبر من صفر.'), { en: 'Enter the proposed weight in kg (scale_proposed_net_kg, above zero).' }); e.status = 400; throw e; }
  const why = String(reason || '').trim();
  if (!why) { const e = Object.assign(new Error('اكتب سبب التعديل (scale_proposed_reason) — من غير سبب مفيش مراجعة.'), { en: 'Enter the reason for the change (scale_proposed_reason) — no reason, no review.' }); e.status = 400; throw e; }
  if (t.scale_dispute_state === 'pending_driver') { const e = new Error('فيه اقتراح مستني قرار السواق بالفعل. استنى ردّه أو كلّم التشغيل.'); e.status = 409; throw e; }
  D.db.prepare("UPDATE weigh_tickets SET scale_proposed_net_kg=?, scale_proposed_by=?, scale_proposed_reason=?, scale_proposed_photo=?, scale_dispute_state='pending_driver', updated_at=? WHERE id=?")
    .run(r2(kg), user.username, why.slice(0, 300), photo || null, now(), t.id);
  try { AL.log({ surface: 'api', role: user.role, ip: '-', action: 'scale_propose', entity: 'weigh_tickets', entity_id: String(t.id), before: { state: t.scale_dispute_state || 'none' }, after: { proposed_kg: r2(kg), reason: why.slice(0, 120), state: 'pending_driver' }, detail: 'اقتراح وزن من العميل على النقلة ' + o.code, username: user.username, request_id: 'scalep-' + t.id }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  try { require('./chat').sys(o.code, 'العميل اعترض على الوزن واقترح ' + r2(kg / 1000) + ' طن، والسبب: ' + why.slice(0, 120) + '. الخطوة الجاية: السواق يرد بالقبول أو الرفض من شاشة الميزان.'); } catch (e) {}
  return { ok: true, op: o.code, state: 'pending_driver', proposed_net_kg: r2(kg), effective_net_kg: totals(o.code).load_kg, message: 'الاقتراح وصل للسواق. الوزن المعتمد لسه الأصلي (' + r2(totals(o.code).load_kg / 1000) + ' طن) لحد ما يوافق.' };
}

// قرار السواق: قبول → الوزن المقترح، رفض → الأصلي
function driverDecide({ op: opCode, ok, note, user }) {
  ensure();
  const o = opOf(opCode); if (!o) { const e = new Error('النقلة غير موجودة. راجع كود النقلة وابعت تاني.'); e.status = 404; throw e; }
  const t = ensureTicket(opCode); if (!t) { const e = new Error('مفيش تذكرة ميزان على النقلة دي.'); e.status = 404; throw e; }
  if (t.scale_dispute_state !== 'pending_driver') { const e = new Error('مفيش اقتراح مستني قرارك. لو العميل عنده تذكرة تانية، خلّيه يبعتها الأول.'); e.status = 409; throw e; }
  const state = ok ? 'accepted' : 'rejected';
  const at = now();
  if (ok) {
    // الوزن المقبول بياخد صف جزء مستقل عشان يفضل أثر التذكرة الأصلية
    const seq = partsOf(o.code, 'load').length + 1;
    D.db.prepare('INSERT INTO weigh_parts(operation,side,seq,gross,tare,net,photo,at,by,created_at,mode) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(o.code, 'load', seq, null, null, r2(t.scale_proposed_net_kg - totals(o.code).load_kg), t.scale_proposed_photo || null, at, 'client+driver', now(), 'adjustment');
  }
  D.db.prepare('UPDATE weigh_tickets SET scale_dispute_state=?, scale_driver_note=?, scale_driver_at=?, scale_driver_by=?, updated_at=? WHERE id=?')
    .run(state, String(note || '').slice(0, 300), at, user.username, at, t.id);
  const after = syncTicket(o.code);
  try { AL.log({ surface: 'api', role: user.role, ip: '-', action: ok ? 'scale_accept' : 'scale_reject', entity: 'weigh_tickets', entity_id: String(t.id), before: { state: 'pending_driver', load_kg: t.load_weight }, after: { state, load_kg: after ? after.load_weight : null, note: String(note || '').slice(0, 120) }, detail: 'قرار السواق على اقتراح الوزن — النقلة ' + o.code, username: user.username, request_id: 'scaled-' + t.id }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  const tot = totals(o.code);
  try { require('./chat').sys(o.code, ok ? ('السواق قبل الاقتراح. الوزن المعتمد بقى ' + r2(tot.load_kg / 1000) + ' طن. الخطوة الجاية: راجع الفاتورة، ولو فيه فرق في السعر كلّم التشغيل.') : ('السواق رفض الاقتراح. الوزن الأصلي هو المعتمد (' + r2(tot.load_kg / 1000) + ' طن) والخلاف اتسجل للتشغيل. الخطوة الجاية: التشغيل يراجع تذكرة الميزان الرسمية ويقرر.')); } catch (e) {}
  return { ok: true, op: o.code, state, effective_net_kg: tot.load_kg, message: ok ? 'قبلت الوزن المقترح. الوزن المعتمد بقى ' + r2(tot.load_kg / 1000) + ' طن.' : 'رفضت الوزن المقترح. الوزن الأصلي هو المعتمد (' + r2(tot.load_kg / 1000) + ' طن) والخلاف اتسجل للتشغيل.' };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  ensure();
  if (p[0] === 'driver' && p[1] === 'ops' && p[2] && p[3] === 'weigh') {
    const o = opOf(p[2]); if (!o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي».');
    const dc = (() => { try { if (u.role === 'driver') return String(u.party || ''); const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : ''; } catch (e) { return ''; } })();
    if (!dc || String(o.driver || '') !== dc) throw forbid('النقلة دي مش على حسابك. افتح «رحلاتي» واختار نقلة من القايمة.');
    if (method === 'GET') return send(res, 200, { op: o.code, ticket: ticketOf(o.code), totals: totals(o.code), parts: partsOf(o.code), limit: limitCheck(o.code) }), true;
    const b = (await readBody(req, 8000)) || {};
    if (p[4] === 'decide') {
      try { return send(res, 200, driverDecide({ op: o.code, ok: b.ok === true, note: b.note, user: u })), true; }
      catch (e) { if (e.status === 409) return send(res, 409, { error: e.message, error_en: e.en || require('./errtext').en(e.message) }), true; if (e.status === 404) throw nf(e.message); throw bad(e.message); }
    }
    try { return send(res, 200, addPart({ op: o.code, side: b.side, gross: b.gross, tare: b.tare, photo: b.photo, at: b.at, by: u.username })), true; }
    catch (e) { if (e.status === 404) throw nf(e.message); if (e.status === 400) return send(res, 400, { error: e.message, error_en: e.en || require('./errtext').en(e.message) }), true; throw bad(e.message); }
  }
  if (p[0] === 'portal' && p[1] === 'ops' && p[2] && p[3] === 'weigh') {
    const o = opOf(p[2]); if (!o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي».');
    const K = require('./compute'); let mine = false;
    try { const c = K.computeAll(); const x = c.maps.ops.get(String(o.code)); mine = !!x && String(x.client || '') === String(u.party || ''); } catch (e) { mine = false; }
    if (!mine) throw forbid('النقلة دي مش على حسابك. افتح «رحلاتي» واختار نقلة من القايمة.');
    if (method === 'GET') return send(res, 200, { op: o.code, ticket: ticketOf(o.code), totals: totals(o.code), parts: partsOf(o.code), limit: limitCheck(o.code) }), true;
    const b = (await readBody(req, 8000)) || {};
    if (p[4] === 'propose') {
      try { return send(res, 200, propose({ op: o.code, net_kg: b.scale_proposed_net_kg, reason: b.scale_proposed_reason, photo: b.scale_proposed_photo, user: u })), true; }
      catch (e) { if (e.status === 409) return send(res, 409, { error: e.message, error_en: e.en || require('./errtext').en(e.message) }), true; if (e.status === 404) throw nf(e.message); if (e.status === 400) return send(res, 400, { error: e.message, error_en: e.en || require('./errtext').en(e.message) }), true; throw bad(e.message); }
    }
    throw bad('مسار غير معروف. المتاح: GET للقراءة، أو POST /propose لاقتراح وزن.');
  }
  return false;
}

module.exports = { ensure, route, addPart, totals, syncTicket, limitCheck, propose, driverDecide, ticketOf, partsOf, SIDES };
