'use strict';
// dwell.js — العطلة (2026-12-15، قرار محمد). الاسم الظاهر «العطلة»؛ أسماء الأعمدة الداخلية dwell.: علامات السواق + تأكيد العميل + الفرق + الحالة + سطر الفاتورة لكل عربية.
// القاعدة: مفيش رفض تلقائي. الفرق أكتر من الحد بيتعلّم «فيها فرق» ويروح مراجعة. مفيش تأكيد عميل = «غير مؤكدة» ووقت السواق هو الأساس.
const D = require('./db');
const AL = require('./actionlog');
const ET = require('./errtext');   // 2026-12-15: كل رد بيرجع error_en كمان

const STAGES = ['load_arrived', 'load_started', 'load_done', 'unload_arrived', 'unload_started', 'unload_done'];
const LABEL = {
  load_arrived: 'وصلت للتحميل', load_started: 'بدأت التحميل', load_done: 'خلصت التحميل',
  unload_arrived: 'وصلت للتفريغ', unload_started: 'بدأت التفريغ', unload_done: 'خلصت التفريغ'
};
const SIDE = { load: 'تحميل', unload: 'تفريغ' };
const sideOf = (st) => String(st).split('_')[0];
const FLAG_MIN = 30;

let ready = false;
function ensure() {
  if (ready) return;
  const cols = [['dwell_json', 'TEXT'], ['dwell_state', 'TEXT'], ['dwell_delta_min', 'REAL'], ['dwell_flagged', 'TEXT'], ['dwell_fee', 'REAL'], ['dwell_calc', 'TEXT']];
  try { const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name)); for (const [c, t] of cols) if (!have.has(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t); } catch (e) {}
  ready = true;
}
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const parse = (v) => { try { return v ? JSON.parse(v) : {}; } catch (e) { return {}; } };
const hours = (ms) => Math.round((ms / 3600000) * 100) / 100;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function cfg() {
  const S = D.getSettings() || {};
  return {
    free_load: S.free_load_hours == null ? 6 : Number(S.free_load_hours),
    free_unload: S.free_unload_hours == null ? 6 : Number(S.free_unload_hours),
    fee: S.dwell_hour_fee_egp == null ? 500 : Number(S.dwell_hour_fee_egp),
    block_hours: S.dwell_block_hours == null ? 6 : Number(S.dwell_block_hours),
    block_fee: S.dwell_block_fee_egp == null ? 500 : Number(S.dwell_block_fee_egp),
    scope: S.dwell_fee_scope || 'per_truck'
  };
}
function opRow(code) { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')); } catch (e) { return null; } }
function plateOf(truck) { try { const t = D.db.prepare('SELECT head_plate FROM trucks WHERE code=?').get(String(truck || '')); return t ? (t.head_plate || '') : ''; } catch (e) { return ''; } }
const CLOSED = (o) => !!(o && (o.closed_at || ['تم التسليم', 'مقفلة مالياً', 'ملغاة'].includes(String(o.status || ''))));

function compute(o) {
  const d = parse(o.dwell_json); const marks = d.marks || {}, acks = d.acks || {}; const c = cfg();
  const out = { stages: {}, deltas: {}, flagged: [], hours: { load: 0, unload: 0 }, free: { load: c.free_load, unload: c.free_unload }, fee_egp: 0, state: '', scope: c.scope, fee_per_hour: c.fee, block_hours: c.block_hours, block_fee_egp: c.block_fee, basis: 'per_block' };
  for (const st of STAGES) {
    const m = marks[st] || null, a = acks[st] || null;
    out.stages[st] = { label: LABEL[st], at: m ? m.at : null, by: m ? m.by : null, role: m ? m.role : null, lat: m && m.lat != null ? +m.lat : null, lng: m && m.lng != null ? +m.lng : null, client_at: a ? a.at : null, client_by: a ? a.by : null };
    if (m && a) {
      const diff = Math.round(Math.abs(Date.parse(a.at) - Date.parse(m.at)) / 60000);
      out.deltas[st] = diff;
      if (diff > FLAG_MIN) out.flagged.push(st);
    }
  }
  out.blocks = { load: 0, unload: 0 };
  for (const side of ['load', 'unload']) {
    const a0 = marks[side + '_arrived'], a1 = marks[side + '_done'];
    if (a0 && a1) {
      const h = hours(Math.max(0, Date.parse(a1.at) - Date.parse(a0.at)));
      const excess = round2(Math.max(0, h - (side === 'load' ? c.free_load : c.free_unload)));
      out.hours[side] = excess;   // للعرض بس — الحساب بالبلوكات
      // 2026-12-15 (قرار محمد): أي زيادة موجبة بتفتح بلوك كامل — ceil(الزيادة ÷ 6)
      out.blocks[side] = excess > 0 ? Math.ceil(round2(excess / (c.block_hours || 6))) : 0;
    }
  }
  out.billable_blocks = round2(out.blocks.load + out.blocks.unload);
  out.fee_egp = round2(out.billable_blocks * c.block_fee);
  const anyAck = Object.keys(acks).length > 0;
  out.state = !anyAck ? 'غير مؤكدة' : (out.flagged.length ? 'فيها فرق' : 'مؤكدة');
  out.has_marks = Object.keys(marks).length > 0;
  return out;
}
function save(o, d) {
  const m = compute(Object.assign({}, o, { dwell_json: JSON.stringify(d) }));
  D.db.prepare('UPDATE operations SET dwell_json=?, dwell_state=?, dwell_delta_min=?, dwell_flagged=?, dwell_fee=?, dwell_calc=? WHERE code=?')
    .run(JSON.stringify(d), m.state, m.flagged.length ? Math.max(...m.flagged.map((s) => m.deltas[s])) : null, m.flagged.join(','), m.fee_egp, JSON.stringify({ hours: m.hours, free: m.free, fee: m.fee_egp, flagged: m.flagged, deltas: m.deltas }), o.code);
  try { D.bump(); } catch (e) {}
  return m;
}
// سطر البيانة في الفاتورة — لكل عربية بلوحة العربية (dwell_fee_scope = per_truck)
function invoiceLines(o) {
  const m = compute(o); const plate = plateOf(o.truck) || o.truck || '';
  const lines = [];
  for (const side of ['load', 'unload']) {
    if (!((m.blocks || {})[side] > 0)) continue;
    // 2026-12-15: النص محايد — بلوك ساعات وعدده، مفيش ادعاء إن السعر للساعة. الحساب نفسه في amount وbasis.
    const blocks = (m.blocks && m.blocks[side]) || 0;
    if (!blocks) continue;
    const billedHours = round2(blocks * (m.block_hours || 6));
    const amount = round2(blocks * m.block_fee_egp);
    lines.push({ kind: 'dwell', op: o.code, truck: o.truck || '', plate, side: SIDE[side], excess_hours: m.hours[side], blocks, block_hours: m.block_hours, block_fee_egp: m.block_fee_egp, billed_hours: billedHours, basis: 'per_block', amount, text: `عطلة ${SIDE[side]} — عربية ${plate}: ${billedHours} ${(billedHours >= 3 && billedHours <= 10) ? 'ساعات' : 'ساعة'} زيادة × ${m.block_fee_egp} = ${amount} ج` });
  }
  return { lines, total: round2(lines.reduce((s, x) => s + x.amount, 0)), state: m.state, flagged: m.flagged, deltas: m.deltas };
}
function view(o) {
  const m = compute(o);
  return { op: o.code, truck: o.truck || null, plate: plateOf(o.truck), status: o.status || null, state: m.state, has_marks: m.has_marks,
    stages: m.stages, deltas: m.deltas, flagged: m.flagged, flag_threshold_min: FLAG_MIN,
    free_hours: m.free, fee_per_hour: m.fee_per_hour, fee_scope: m.scope, billable_hours: m.hours, billable_blocks: m.blocks, fee_egp: m.fee_egp,
    block_hours: m.block_hours, block_fee_egp: m.block_fee_egp, basis: m.basis,
    invoice: invoiceLines(o), labels: LABEL, stages_order: STAGES };
}

function record({ op, stage, at, lat, lng, user, ip }) {
  ensure();
  const o = opRow(op); if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  if (!STAGES.includes(String(stage))) { const e = new Error('اختار مرحلة من الستة: ' + STAGES.join(' · ') + ' — وابعت الحقل stage بالقيمة الإنجليزية.'); e.status = 400; throw e; }
  const d = parse(o.dwell_json); d.marks = d.marks || {};
  if (d.marks[stage]) { const e = new Error('المرحلة «' + LABEL[stage] + '» مسجّلة بالفعل في ' + d.marks[stage].at + ' — سجّل المرحلة اللي بعدها، ولو الوقت غلط كلّم التشغيل يعدّله.'); e.status = 409; e.extra = { stage, at: d.marks[stage].at }; throw e; }
  const when = at ? new Date(String(at)) : new Date();
  if (isNaN(when.getTime())) { const e = new Error('الوقت غير مقروء — ابعته بصيغة ISO 8601 زي 2026-12-15T09:30:00Z.'); e.status = 400; throw e; }
  if (when.getTime() > Date.now() + 5 * 60000) { const e = new Error('الوقت في المستقبل. سجّل الوقت الحالي، ولو الحدث حصل بدري ابعته بوقته الفعلي.'); e.status = 400; throw e; }
  d.marks[stage] = { at: when.toISOString().replace(/\.\d+Z$/, 'Z'), by: user.username, role: user.role, lat: lat == null ? null : +lat, lng: lng == null ? null : +lng };
  const m = save(o, d);
  try { AL.log({ surface: 'api', role: user.role, ip: ip || '-', action: 'dwell_mark', entity: 'operations', entity_id: o.code, before: null, after: { stage, at: d.marks[stage].at, state: m.state }, detail: 'علامة عطلة: ' + LABEL[stage], username: user.username, request_id: 'dwell-' + o.code + '-' + stage }); } catch (e) {}
  return Object.assign({ ok: true, stage, label: LABEL[stage], at: d.marks[stage].at, state: m.state, duplicate: false }, view(Object.assign({}, o, { dwell_json: JSON.stringify(d) })));
}

function ack({ op, stage, at, user, ip }) {
  ensure();
  const o = opRow(op); if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  if (!STAGES.includes(String(stage))) { const e = new Error('اختار مرحلة من الستة: ' + STAGES.join(' · ') + ' — وابعت الحقل stage بالقيمة الإنجليزية.'); e.status = 400; throw e; }
  const d = parse(o.dwell_json); d.marks = d.marks || {}; d.acks = d.acks || {};
  if (!d.marks[stage]) { const e = new Error('مفيش علامة سواق على «' + LABEL[stage] + '» لسه. استنى السواق يسجّلها من تطبيقه، أو سجّلها من شاشة النقلة، وبعدها أكّد.'); e.status = 409; throw e; }
  if (d.acks[stage]) { const e = new Error('تأكيدك على «' + LABEL[stage] + '» مسجّل بالفعل في ' + d.acks[stage].at + ' — أكّد مرحلة تانية، ولو الوقت غلط كلّم التشغيل.'); e.status = 409; e.extra = { stage, at: d.acks[stage].at }; throw e; }
  const when = at ? new Date(String(at)) : new Date();
  if (isNaN(when.getTime())) { const e = new Error('الوقت غير مقروء — ابعته بصيغة ISO 8601 زي 2026-12-15T09:30:00Z.'); e.status = 400; throw e; }
  d.acks[stage] = { at: when.toISOString().replace(/\.\d+Z$/, 'Z'), by: user.username };
  const m = save(o, d);
  try { AL.log({ surface: 'api', role: user.role, ip: ip || '-', action: 'dwell_ack', entity: 'operations', entity_id: o.code, before: null, after: { stage, at: d.acks[stage].at, state: m.state, flagged: m.flagged }, detail: 'تأكيد عميل على عطلة: ' + LABEL[stage], username: user.username, request_id: 'dwellack-' + o.code + '-' + stage }); } catch (e) {}
  return Object.assign({ ok: true, stage, label: LABEL[stage], at: d.acks[stage].at, state: m.state }, view(Object.assign({}, o, { dwell_json: JSON.stringify(d) })));
}

function myDriverCode(u) {
  try { if (u.role === 'driver') return String(u.party || ''); const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : ''; } catch (e) { return ''; }
}
function clientOwns(u, o) {
  try { const K = require('./compute'); const c = K.computeAll(); const x = c.maps.ops.get(String(o.code)); if (!x) return false; return String(x.client || '') === String(u.party || ''); } catch (e) { return false; }
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  const ip = (req.socket && req.socket.remoteAddress) || null;
  ensure();
  // السواق: /api/driver/ops/<op>/dwell
  if (p[0] === 'driver' && p[1] === 'ops' && p[2] && p[3] === 'dwell') {
    const o = opRow(p[2]); if (!o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وابعت تاني.');
    const dc = myDriverCode(u);
    if (!dc || String(o.driver || '') !== dc) throw forbid('النقلة دي مش على حسابك. افتح «رحلاتي» واختار نقلة من القايمة.');
    if (CLOSED(o)) throw forbid('النقلة خلصت، فمفيش علامات عطلة جديدة. لو محتاج تسجّل وقت فات، كلّم التشغيل يفتح النقلة.');
    if (method === 'GET') return send(res, 200, view(o)), true;
    const b = (await readBody(req, 4000)) || {};
    try { return send(res, 200, record({ op: o.code, stage: b.stage, at: b.at, lat: b.lat, lng: b.lng, user: u, ip })), true; }
    catch (e) { if (e.status === 409) return send(res, 409, { error: e.message, error_en: ET.en(e.message), code: 'DWELL_DUPLICATE', stage: e.extra && e.extra.stage, at: e.extra && e.extra.at }), true; if (e.status === 404) throw nf(e.message); throw bad(e.message); }
  }
  // العميل: /api/portal/ops/<op>/dwell  و  /dwell-ack
  if (p[0] === 'portal' && p[1] === 'ops' && p[2] && (p[3] === 'dwell' || p[3] === 'dwell-ack')) {
    const o = opRow(p[2]); if (!o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وابعت تاني.');
    if (!clientOwns(u, o)) throw forbid('النقلة دي مش على حسابك. افتح «رحلاتي» واختار نقلة من القايمة.');
    if (p[3] === 'dwell' && method === 'GET') return send(res, 200, view(o)), true;
    if (p[3] === 'dwell-ack' && method === 'POST') {
      const b = (await readBody(req, 4000)) || {};
      try { return send(res, 200, ack({ op: o.code, stage: b.stage, at: b.at, user: u, ip })), true; }
      catch (e) { if (e.status === 409) return send(res, 409, { error: e.message, error_en: ET.en(e.message), code: 'DWELL_ACK_CONFLICT', stage: e.extra && e.extra.stage, at: e.extra && e.extra.at }), true; if (e.status === 404) throw nf(e.message); throw bad(e.message); }
    }
  }
  return false;
}

module.exports = { ensure, route, record, ack, view, compute, invoiceLines, STAGES, LABEL, FLAG_MIN };
