'use strict';
// dwell.js — العطلة (2026-12-15، قرار محمد). الاسم الظاهر «العطلة»؛ أسماء الأعمدة الداخلية dwell.: علامات السواق + تأكيد العميل + الفرق + الحالة + سطر الفاتورة لكل عربية.
// القاعدة: لا رفض تلقائي. والفرق الأكثر من الحد يُعلَّم «فيها فرق» ويذهب للمراجعة. ولا تأكيد عميل = «غير مؤكدة»، ووقت السواق هو الأساس.
const D = require('./db');
const AL = require('./actionlog');
const ET = require('./errtext');   // 2026-12-15: كل رد يرجع error_en أيضًا

const STAGE_COLS = ['load_arrived_at', 'load_started_at', 'load_done_at', 'unload_arrived_at', 'unload_started_at', 'unload_done_at'];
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
  const cols = [['dwell_json', 'TEXT'], ['dwell_state', 'TEXT'], ['dwell_delta_min', 'REAL'], ['dwell_flagged', 'TEXT'], ['dwell_fee', 'REAL'], ['dwell_calc', 'TEXT'], ['dwell_discount_egp', 'REAL'], ['dwell_discount_pct', 'REAL'], ['dwell_discount_reason', 'TEXT'], ['dwell_discount_by', 'TEXT'], ['dwell_discount_at', 'TEXT']];
  for (const c of STAGE_COLS) cols.push([c, 'TEXT']);
  cols.push(['dwell_system', 'TEXT']);   // DWELL-FEE-NOT-INVOICED: نظام العطلة اللي النقلة بدأت بيه ('c_det' قديم · 'dwell_fee' جديد) — بيتحدد وقت الإنشاء ويثبت
  cols.push(['moving_to_load_at', 'TEXT']);   // بند 165: حدث تتبع منفصل، مش مرحلة من الست
  try { const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name)); for (const [c, t] of cols) if (!have.has(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t); } catch (e) {}
  // بند 166: وقت كل مرحلة يتخزن على صف النقلة نفسه، مش في JSON بس — البوليصة والبيانة والتطبيق بيقراوه من هنا
  for (const c of STAGE_COLS) { try { D.db.exec("UPDATE operations SET " + c + "=json_extract(dwell_json,'$.marks." + c.slice(0, -3) + ".at') WHERE dwell_json IS NOT NULL AND " + c + " IS NULL AND json_extract(dwell_json,'$.marks." + c.slice(0, -3) + ".at') IS NOT NULL"); } catch (e) {} }
  ready = true;
}
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const parse = (v) => { try { return v ? JSON.parse(v) : {}; } catch (e) { return {}; } };
const hours = (ms) => Math.round((ms / 3600000) * 100) / 100;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285264637): «٥٠٠ كل ٦ ساعات، وأول ٦ ساعات حمولة وتفريغ بـ٥٠٠، ده للمحلي،
// وكل مكان بيتكتب له بنوده». يعني: مفيش بلوك مجاني، والبلوك ٦ ساعات بـ٥٠٠، وأي جزء من البلوك = بلوك كامل.
// مصدر واحد للأرقام: نفس مفاتيح الإعدادات اللي بقتل الفاتورة وشاشة العطلة (det_block_hours · det_rate_amount ·
// det_free_hours_load/unload). مفاتيح dwell_* القديمة بتتقري كاحتياطي لو موجودة، مفيش رقمين.
function numSetting(S, keys, dflt) {
  for (const k of keys) { const v = S[k]; if (v != null && String(v).trim() !== '' && Number.isFinite(+v)) return +v; }
  return dflt;
}
// ١ يناير ٢٠٢٧ (UJ-DISP-07 · test/evt2-disp072-proof.test.cjs): المفتاح الرسمي det_rate_amount
//   و«الاحتياطي» القديم dwell_block_fee_egp الاتنين موجودين في الافتراضيات بقيمة ٥٠٠، فالقراءة
//   بالترتيب كانت بتاخد الرسمي دايمًا — يعني تغيير dwell_block_fee_egp (٣٠٠) ماكانش بيتقرا خالص.
//   القاعدة: **المفتاح اللي اتغيّر عن افتراضيه هو اللي بيتقرا**. لو الاتنين اتغيروا ⇒ الرسمي (مصدر واحد).
function preferExplicit(S, official, legacy, dflt) {
  const pick = (v) => (v != null && String(v).trim() !== '' && Number.isFinite(+v)) ? +v : null;
  const o = pick(S[official]), l = pick(S[legacy]);
  const oChanged = o != null && o !== dflt, lChanged = l != null && l !== dflt;
  if (lChanged && !oChanged) return l;
  if (oChanged && !lChanged) return o;
  if (o != null) return o;
  if (l != null) return l;
  return dflt;
}

function cfg() {
  const S = D.getSettings() || {};
  return {
    // أول بلوك مدفوع: السماح الافتراضي صفر (كان ٦)
    // قرار ٢٨ ديسمبر: مفيش بلوك مجاني. المفتاح القديم free_*_hours (افتراضي ٦) مابيتقريش خلاص —
    // اللي عايز سماح بيكتبه صريح في det_free_hours_*.
    free_load: numSetting(S, ['det_free_hours_load'], 0),
    free_unload: numSetting(S, ['det_free_hours_unload'], 0),
    fee: preferExplicit(S, 'det_rate_amount', 'dwell_hour_fee_egp', 500),
    block_hours: numSetting(S, ['det_block_hours', 'dwell_block_hours'], 6),
    block_fee: preferExplicit(S, 'det_rate_amount', 'dwell_block_fee_egp', 500),
    // قرار محمد ٢١ ديسمبر: البراد ٧٥٠ لكل ٦ ساعات — كان بياخد ٥٠٠ زي الفرش.
    block_fee_reefer: preferExplicit(S, 'det_rate_amount_reefer', 'dwell_block_fee_reefer_egp', 750),
    scope: S.dwell_fee_scope || 'per_truck'
  };
}
// بنود المكان: places.det_profile ممكن يكتب block_hours / block_fee / free_hours للمكان ده («كل مكان بيتكتب له بنوده»).
// أي مكان من غير بنود = الإعداد العام. مفيش مصدر تالت.
// نوع العربية: البراد/المبردة/الريفير ليه سعر بلوك مختلف. النوع ممكن يجي على النقلة أو من سجل العربية.
const REEFER_RE = /براد|مبرده|مبردة|ريفير|reefer/i;
function isReeferTruck(o) {
  try {
    const tt = String((o && (o.truck_type || o.truckType)) || '').trim();
    if (tt) return REEFER_RE.test(tt);
    if (o && o.truck) { const t = D.db.prepare('SELECT type FROM trucks WHERE code=?').get(String(o.truck)); return !!(t && REEFER_RE.test(String(t.type || ''))); }
  } catch (e) { /* مش عارفين النوع ⇒ الفرش */ }
  return false;
}
function placeBlockCfg(o) {
  const base = cfg();
  if (isReeferTruck(o)) base.block_fee = base.block_fee_reefer;
  try {
    const pid = (o && (o.from_place_id || o.from_place)) || null;
    if (!pid) return base;
    const row = D.db.prepare('SELECT det_profile FROM places WHERE code=? OR id=?').get(String(pid), +pid || -1);
    if (!row || !row.det_profile) return base;
    const pr = typeof row.det_profile === 'string' ? JSON.parse(row.det_profile) : row.det_profile;
    const out = Object.assign({}, base);
    if (pr && Number.isFinite(+pr.block_hours) && +pr.block_hours > 0) out.block_hours = +pr.block_hours;
    if (pr && Number.isFinite(+pr.block_fee) && +pr.block_fee >= 0) out.block_fee = +pr.block_fee;
    if (pr && Number.isFinite(+pr.free_hours) && +pr.free_hours >= 0) { out.free_load = +pr.free_hours; out.free_unload = +pr.free_hours; }
    out.place_terms = (pr && pr.terms) ? String(pr.terms) : null;
    out.source = 'place';
    return out;
  } catch (e) { return base; }
}
function opRow(code) { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')); } catch (e) { return null; } }
function plateOf(truck) { try { const t = D.db.prepare('SELECT head_plate FROM trucks WHERE code=?').get(String(truck || '')); return t ? (t.head_plate || '') : ''; } catch (e) { return ''; } }
const CLOSED = (o) => !!(o && (o.closed_at || ['تم التسليم', 'مقفلة مالياً', 'ملغاة'].includes(String(o.status || ''))));

function compute(o) {
  const d = parse(o.dwell_json); const marks = d.marks || {}; const c = placeBlockCfg(o);
  const out = { stages: {}, deltas: {}, flagged: [], review: { needs: false, reasons: [] }, reports: Array.isArray(d.reports) ? d.reports : [], hours: { load: 0, unload: 0 }, free: { load: c.free_load, unload: c.free_unload }, fee_egp: 0, state: '', scope: c.scope, fee_per_hour: c.fee, block_hours: c.block_hours, block_fee_egp: c.block_fee, basis: 'per_block' };
  // 2026-12-19 (قرار محمد عبر main): مفيش تأكيد عميل لكل علامة. السواق هو اللي بيوثّق، والعميل بيشوف بعدين
  // ولو عنده خلاف بيعمل بلاغ على المرحلة (d.reports). فوقت السواق هو الأساس ومفيش دلتا مع تأكيد عميل.
  for (const st of STAGES) {
    const m = marks[st] || null;
    out.stages[st] = { label: LABEL[st], at: m ? m.at : null, by: m ? m.by : null, role: m ? m.role : null, lat: m && m.lat != null ? +m.lat : null, lng: m && m.lng != null ? +m.lng : null };
  }
  // (أ) علامة خارج الترتيب: وقت مرحلة أقدم من اللي قبلها، أو خلاص من غير وصول على نفس الجهة
  const seq = STAGES.map((st) => ({ st, t: marks[st] && marks[st].at ? Date.parse(marks[st].at) : null })).filter((x) => x.t != null && !isNaN(x.t));
  for (let i = 1; i < seq.length; i++) {
    if (seq[i].t < seq[i - 1].t) { out.review.reasons.push({ kind: 'out_of_order', stage: seq[i].st, at: marks[seq[i].st].at, after_stage: seq[i - 1].st, detail: '«' + LABEL[seq[i].st] + '» اتسجلت قبل «' + LABEL[seq[i - 1].st] + '»' }); out.flagged.push(seq[i].st); }
  }
  for (const side of ['load', 'unload']) {
    const a0 = marks[side + '_arrived'], a1 = marks[side + '_done'];
    if (a1 && !a0) { out.review.reasons.push({ kind: 'out_of_order', stage: side + '_done', at: a1.at, after_stage: side + '_arrived', detail: '«' + LABEL[side + '_done'] + '» اتسجلت من غير «' + LABEL[side + '_arrived'] + '»' }); out.flagged.push(side + '_done'); }
  }
  out.blocks = { load: 0, unload: 0 };
  out.live = { load: false, unload: false };
  for (const side of ['load', 'unload']) {
    const a0 = marks[side + '_arrived'], a1 = marks[side + '_done'];
    // ٢٨ ديسمبر ٢٠٢٦ (أمر main): العطلة بتتحسب **حيّة** طول ما العربية واقفة — من غير علامة «خلص»
    // النهاية = الوقت الحالي (مش صفر). النقلة المقفولة من غير علامة خلاص مالهاش عطلة حيّة.
    const _live = !a1 && !!a0 && !CLOSED(o);
    const _endAt = a1 ? a1.at : (_live ? now() : null);
    if (_live) out.live[side] = true;
    if (a0 && _endAt) {
      const h = hours(Math.max(0, Date.parse(_endAt) - Date.parse(a0.at)));
      const excess = round2(Math.max(0, h - (side === 'load' ? c.free_load : c.free_unload)));
      out.hours[side] = excess;   // للعرض بس — الحساب بالبلوكات
      // 2026-12-15 (قرار محمد): أي زيادة موجبة بتفتح بلوك كامل — ceil(الزيادة ÷ 6)
      out.blocks[side] = excess > 0 ? Math.ceil(round2(excess / (c.block_hours || 6))) : 0;
      // (ب) عطلة عدّت السماح المجاني
      if (excess > 0) { const free = side === 'load' ? c.free_load : c.free_unload; out.review.reasons.push({ kind: 'dwell_over_free', side: side, stage: side + '_done', hours: excess, free: free, blocks: out.blocks[side], detail: 'عطلة ' + SIDE[side] + ' ' + excess + ' ساعة زيادة عن السماح (' + free + ' ساعات)' }); out.flagged.push(side + '_done'); }
    }
  }
  out.billable_blocks = round2(out.blocks.load + out.blocks.unload);
  out.fee_before_discount = round2(out.billable_blocks * c.block_fee);
  // 2026-12-15 (طلب محمد): خصم على بند العطلة — مبلغ أو نسبة، بسبب إجباري، والإجمالي مايقلبش سالب
  const dEgp = o.dwell_discount_egp == null ? null : Number(o.dwell_discount_egp);
  const dPct = o.dwell_discount_pct == null ? null : Number(o.dwell_discount_pct);
  let disc = 0;
  if (dEgp != null && dEgp > 0) disc = dEgp;
  else if (dPct != null && dPct > 0) disc = round2(out.fee_before_discount * dPct / 100);
  disc = Math.min(round2(disc), out.fee_before_discount);
  out.discount_egp = disc;
  out.discount_pct = dEgp != null && dEgp > 0 ? null : dPct;
  out.discount_reason = o.dwell_discount_reason || null;
  out.discount_by = o.dwell_discount_by || null;
  out.discount_at = o.dwell_discount_at || null;
  out.fee_after_discount = round2(out.fee_before_discount - disc);
  out.fee_egp = out.fee_after_discount;
  out.review.needs = out.review.reasons.length > 0;
  out.state = !Object.keys(marks).length ? 'من غير علامات' : (out.review.needs ? 'تحتاج مراجعة' : 'مسجّلة');   // 2026-12-19: الحالة من المراجعة الجديدة، مفيش «مؤكدة/غير مؤكدة» بتأكيد عميل
  out.has_marks = Object.keys(marks).length > 0;
  return out;
}
function save(o, d) {
  const m = compute(Object.assign({}, o, { dwell_json: JSON.stringify(d) }));
  const marks = (d && d.marks) || {};
  const atCols = STAGE_COLS.map((c) => (marks[c.slice(0, -3)] && marks[c.slice(0, -3)].at) || null);
  D.db.prepare('UPDATE operations SET dwell_json=?, dwell_state=?, dwell_delta_min=?, dwell_flagged=?, dwell_fee=?, dwell_calc=?, ' + STAGE_COLS.map((c) => c + '=?').join(', ') + ' WHERE code=?')
    .run(JSON.stringify(d), m.state, m.flagged.length ? Math.max(...m.flagged.map((s) => m.deltas[s])) : null, m.flagged.join(','), m.fee_egp, JSON.stringify({ hours: m.hours, free: m.free, fee: m.fee_egp, flagged: m.flagged, deltas: m.deltas }), ...atCols, o.code);
  // 2026-12-25 (قرار محمد ٣:١٧م): أي مبلغ عطلة بيظهر على النقلة = بانتظار اعتماد الأدمن.
  // المبلغ المعتمد مايتلغيش بتسجيل علامة تانية — الفاتورة بتاخد المعتمد بس.
  try {
    if (m.fee_egp > 0 && String(o.dwell_fee_review || '') !== 'معتمد') D.db.prepare("UPDATE operations SET dwell_fee_review='بانتظار الاعتماد' WHERE code=?").run(o.code);
  } catch (e) {}
  try { D.bump(); } catch (e) {}
  return m;
}
// سطر البيانة في الفاتورة — لكل عربية بلوحة العربية (dwell_fee_scope = per_truck)
function invoiceLines(o) {
  const m = compute(o); const plate = plateOf(o.truck) || o.truck || '';
  const lines = [];
  for (const side of ['load', 'unload']) {
    if (!((m.blocks || {})[side] > 0)) continue;
    // 2026-12-15: النص محايد — بلوك ساعات وعدده، ولا ادعاء بأن السعر للساعة. الحساب نفسه في amount وbasis.
    const blocks = (m.blocks && m.blocks[side]) || 0;
    if (!blocks) continue;
    const billedHours = round2(blocks * (m.block_hours || 6));
    const amount = round2(blocks * m.block_fee_egp);
    lines.push({ kind: 'dwell', op: o.code, truck: o.truck || '', plate, side: SIDE[side], excess_hours: m.hours[side], blocks, block_hours: m.block_hours, block_fee_egp: m.block_fee_egp, billed_hours: billedHours, basis: 'per_block', amount, text: `عطلة ${SIDE[side]} — عربية ${plate}: ${billedHours} ${(billedHours >= 3 && billedHours <= 10) ? 'ساعات' : 'ساعة'} زيادة × ${m.block_fee_egp} = ${amount} ج` });
  }
  if (m.discount_egp > 0) {
    lines.push({ kind: 'dwell_discount', op: o.code, truck: o.truck || '', plate, side: null, basis: m.discount_pct ? 'pct' : 'egp', pct: m.discount_pct, amount: -m.discount_egp, reason: m.discount_reason || '', by: m.discount_by || null, at: m.discount_at || null,
      text: `خصم عطلة — عربية ${plate}: ${m.fee_before_discount} − ${m.discount_egp} = ${m.fee_after_discount} ج${m.discount_reason ? ' (السبب: ' + m.discount_reason + ')' : ''}` });
  }
  return { lines, total: round2(lines.reduce((s, x) => s + x.amount, 0)), state: m.state, flagged: m.flagged, deltas: m.deltas, fee_before_discount: m.fee_before_discount, discount_egp: m.discount_egp, fee_after_discount: m.fee_after_discount };
}
// 2026-12-19 (قرار محمد عبر main): السواق مش بيشوف العطلة ولا البلوكات قبل ما الست ساعات المجانية تعدي.
// الحساب: لكل جهة، من وقت الوصول (وصلت للتحميل/التفريغ) لحد الخلاص أو دلوقتي. تحت السماح = مخفي خالص.
function driverHours(o) {
  const d = parse(o.dwell_json); const marks = d.marks || {}; const c = placeBlockCfg(o);
  const nowMs = Date.now();
  const side = (startKey, endKey, free) => {
    const s = marks[startKey] && marks[startKey].at ? Date.parse(marks[startKey].at) : null;
    if (s == null) return { started: false, hours: 0, free_hours: free, hours_left: free, visible: false };
    const e = marks[endKey] && marks[endKey].at ? Date.parse(marks[endKey].at) : nowMs;
    const h = Math.max(0, (e - s) / 3600000);
    return { started: true, hours: round2(h), free_hours: free, hours_left: round2(Math.max(0, free - h)), visible: h > free };
  };
  return { load: side('load_arrived', 'load_done', c.free_load), unload: side('unload_arrived', 'unload_done', c.free_unload), block_hours: c.block_hours, block_fee_egp: c.block_fee };
}
// عرض السواق: قبل انتهاء السماح = مفيش فلوس ولا بلوكات ولا بنود فاتورة. بعده = البلوك بسعر الإعداد (٥٠٠ ج افتراضي).
function driverView(o) {
  const v = view(o); const hs = driverHours(o);
  const anyVisible = !!(hs.load.visible || hs.unload.visible);
  if (!anyVisible) {
    for (const k of ['fee_egp', 'fee_per_hour', 'billable_blocks', 'billable_hours', 'invoice', 'fee_before_discount', 'discount_egp', 'discount_pct', 'discount_reason', 'discount_by', 'discount_at', 'fee_after_discount', 'block_fee_egp', 'block_hours', 'basis']) delete v[k];
    v.dwell_hidden = true;
    v.dwell = { load: hs.load, unload: hs.unload };   // 2026-12-19: ولا سعر البلوك ولا طوله يتسرّب جوه dwell قبل السماح
    return v;
  } else {
    v.dwell_hidden = false;
    v.block_hours = hs.block_hours; v.block_fee_egp = hs.block_fee_egp;
  }
  v.dwell = hs;   // كم ساعة عدت وكم فاضل من السماح لكل جهة
  return v;
}
// نسخة العطلة اللي بتوصل لشاشة السواق (كانت K.detView مباشرة)
function driverDet(o) {
  const hs = driverHours(o);
  if (!hs.load.visible && !hs.unload.visible) return { hidden: true, dwell: { load: hs.load, unload: hs.unload }, terms: '', status: '', load_hours: null, unload_hours: null };   // 2026-12-19: مفيش سعر/طول بلوك جوه dwell قبل السماح
  const K = require('./compute'); const d = K.detView(o, 'supplier', false, true) || {};
  return Object.assign({ hidden: false, dwell: hs, block_hours: hs.block_hours, block_fee_egp: hs.block_fee_egp }, d);
}

function view(o) {
  const m = compute(o);
  return { op: o.code, truck: o.truck || null, plate: plateOf(o.truck), status: o.status || null, state: m.state, has_marks: m.has_marks,
    moving_to_load_at: o.moving_to_load_at || null,
    stages: m.stages, deltas: m.deltas, flagged: m.flagged, flag_threshold_min: FLAG_MIN,
    free_hours: m.free, fee_per_hour: m.fee_per_hour, fee_scope: m.scope, billable_hours: m.hours, billable_blocks: m.blocks, fee_egp: m.fee_egp,
    block_hours: m.block_hours, block_fee_egp: m.block_fee_egp, basis: m.basis,
    fee_before_discount: m.fee_before_discount, discount_egp: m.discount_egp, discount_pct: m.discount_pct, discount_reason: m.discount_reason, discount_by: m.discount_by, discount_at: m.discount_at, fee_after_discount: m.fee_after_discount,
    invoice: invoiceLines(o), labels: LABEL, stages_order: STAGES };
}

function record({ op, stage, at, lat, lng, user, ip }) {
  ensure();
  const o = opRow(op); if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  if (String(stage) === 'moving_to_load') {   // بند 165: «بدأت أتحرك ناحية التحميل» — حدث منفصل، مش مرحلة، ومش داخل حساب العطلة
    if (o.moving_to_load_at) { const e = new Error('وقت «بدأت أتحرك» مسجّل بالفعل في ' + o.moving_to_load_at); e.status = 409; throw e; }
    const w = at ? new Date(String(at)) : new Date();
    if (isNaN(w.getTime())) { const e = new Error('الوقت غير مقروء — أرسله بصيغة ISO 8601.'); e.status = 400; throw e; }
    const tt = w.toISOString().replace(/\.\d+Z$/, 'Z');
    D.db.prepare('UPDATE operations SET moving_to_load_at=? WHERE code=?').run(tt, o.code);
    try { D.bump(); } catch (e) {}
    try { AL.log({ surface: 'api', role: user.role, ip: ip || '-', action: 'moving_to_load', entity: 'operations', entity_id: o.code, before: null, after: { at: tt }, detail: 'بدء الحركة ناحية التحميل' }); } catch (e) {}
    return Object.assign({ ok: true, stage: 'moving_to_load', at: tt, moving_to_load_at: tt }, view(opRow(o.code)));
  }
  if (!STAGES.includes(String(stage))) { const e = new Error('اختار مرحلة من الستة: ' + STAGES.join(' · ') + ' — وابعت الحقل stage بالقيمة الإنجليزية.'); e.status = 400; throw e; }
  const d = parse(o.dwell_json); d.marks = d.marks || {};
  if (d.marks[stage]) { const e = new Error('المرحلة «' + LABEL[stage] + '» مسجّلة بالفعل في ' + d.marks[stage].at + ' — سجّل المرحلة التالية، وإن كان الوقت خطأً فتواصل مع التشغيل ليعدّله.'); e.status = 409; e.extra = { stage, at: d.marks[stage].at }; throw e; }
  const when = at ? new Date(String(at)) : new Date();
  if (isNaN(when.getTime())) { const e = new Error('الوقت غير مقروء — أرسله بصيغة ISO 8601 مثل 2026-12-15T09:30:00Z.'); e.status = 400; throw e; }
  if (when.getTime() > Date.now() + 5 * 60000) { const e = new Error('الوقت في المستقبل. سجّل الوقت الحالي، ولو الحدث حصل بدري ابعته بوقته الفعلي.'); e.status = 400; throw e; }
  d.marks[stage] = { at: when.toISOString().replace(/\.\d+Z$/, 'Z'), by: user.username, role: user.role, lat: lat == null ? null : +lat, lng: lng == null ? null : +lng };
  const m = save(o, d);
  try { AL.log({ surface: 'api', role: user.role, ip: ip || '-', action: 'dwell_mark', entity: 'operations', entity_id: o.code, before: null, after: { stage, at: d.marks[stage].at, state: m.state }, detail: 'علامة عطلة: ' + LABEL[stage], username: user.username, request_id: 'dwell-' + o.code + '-' + stage }); } catch (e) {}
  return Object.assign({ ok: true, stage, label: LABEL[stage], at: d.marks[stage].at, state: m.state, duplicate: false }, view(Object.assign({}, o, { dwell_json: JSON.stringify(d) })));
}

// 2026-12-19 (قرار محمد عبر main): بدل «تأكيد العميل لكل علامة» — العميل بيعمل بلاغ على مرحلة.
// البلاغ مش تأكيد: مش بيغيّر وقت العلامة ولا بيمنع حساب العطلة، وبيوصل للتشغيل في المراجعة.
function report({ op, stage, note, user, ip }) {
  ensure();
  const o = opRow(op); if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  if (!STAGES.includes(String(stage))) { const e = new Error('اختار مرحلة من الستة: ' + STAGES.join(' · ') + ' — وابعت الحقل stage بالقيمة الإنجليزية.'); e.status = 400; throw e; }
  const d = parse(o.dwell_json); d.marks = d.marks || {}; d.reports = Array.isArray(d.reports) ? d.reports : [];
  if (!d.marks[stage]) { const e = new Error('مفيش علامة على «' + LABEL[stage] + '» لسه — البلاغ بيتسجل على مرحلة السواق سجّلها.'); e.status = 409; throw e; }
  const why = String(note || '').trim();
  if (why.length < 3) { const e = new Error('اكتب سبب البلاغ (٣ حروف على الأقل) وابعت تاني.'); e.status = 400; throw e; }
  const at = now();
  const who = String((user && user.username) || '');
  const prev = d.reports.find((r) => r && r.stage === stage && r.by === who);
  if (prev) { prev.note = why.slice(0, 500); prev.at = at; }
  else d.reports.push({ stage: stage, at: at, by: who, role: 'client', note: why.slice(0, 500) });
  const m = save(o, d);
  try { AL.log({ surface: 'api', role: user.role, ip: ip || '-', action: 'dwell_report', entity: 'operations', entity_id: o.code, before: null, after: { stage, note: why.slice(0, 120), state: m.state }, detail: 'بلاغ عميل على مرحلة: ' + LABEL[stage], username: user.username, request_id: 'dwellrep-' + o.code + '-' + stage }); } catch (e) {}
  try { D.audit(user.username, 'dwell_report', 'operations', o.code, { stage: stage, note: why.slice(0, 300) }); } catch (e) {}
  return Object.assign({ ok: true, stage, label: LABEL[stage], at: at, state: m.state, reports: m.reports }, view(Object.assign({}, o, { dwell_json: JSON.stringify(d) })));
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
    const o = opRow(p[2]); if (!o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وأعد الإرسال.');
    const dc = myDriverCode(u);
    if (!dc || String(o.driver || '') !== dc) throw forbid('هذه النقلة ليست على حسابك. افتح «رحلاتي» واختر نقلة من القائمة.');
    if (CLOSED(o)) throw forbid('النقلة خلصت، فمفيش علامات عطلة جديدة. لو يحتاج تسجّل وقت فات، كلّم التشغيل يفتح النقلة.');
    if (method === 'GET') return send(res, 200, driverView(o)), true;   // 2026-12-19: عرض السواق — العطلة مخفية قبل انتهاء السماح
    const b = (await readBody(req, 4000)) || {};
    try {
      // DWELL-MARKS-NEVER-RECORDED (٢٥ ديسمبر ٢٠٢٦): المسار كان بيقرا الجسم وبس ويرجّع العرض من غير ما ينادي
      // record() — يعني علامات العطلة من تطبيق السواق عمرها ما اتسجلت، فالعطلة ما اتحسبتش ولا اتخصمت.
      // التطبيق بيبعت {stage, at, lat, lng} بمفاتيح المراحل الستة نفسها (dwell.dart:118-122).
      const _out = record({ op: o.code, stage: b.stage, at: b.at || b.time || null, lat: b.lat, lng: b.lng, user: u, ip });
      return send(res, 200, Object.assign({ mark: { stage: _out.stage, at: _out.at, state: _out.state } }, driverView(Object.assign({}, opRow(o.code)))), true);   // 2026-12-19: نفس العرض المخفي للسواق بعد التسجيل
    }
    catch (e) { if (e.status === 409) return send(res, 409, { error: e.message, error_en: ET.en(e.message), code: 'DWELL_DUPLICATE', stage: e.extra && e.extra.stage, at: e.extra && e.extra.at }), true; if (e.status === 404) throw nf(e.message); throw bad(e.message); }
  }
  // الستاف: /api/ops/<op>/dwell (قراءة) — 2026-12-17: الشاشة محتاجة الرسم قبل/بعد قبل الخصم
  if (p[0] === 'ops' && p[1] && p[2] === 'dwell' && method === 'GET') {
    const role0 = String(u.role || '');
    if (!require('./roles').roleIn(u, ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr'])) throw forbid('العطلة وخصمها من التشغيل أو المحاسبة.');
    const o0 = opRow(p[1]); if (!o0) throw nf('النقلة غير موجودة.');
    return send(res, 200, view(o0)), true;
  }
  // الستاف: /api/ops/<op>/dwell-fee/approve | /reject — اعتماد مبلغ العطلة (قرار محمد ٣:١٧م)
  if (p[0] === 'ops' && p[1] && p[2] === 'dwell-fee' && method === 'POST' && ['approve', 'reject'].includes(String(p[3] || ''))) {
    const role = String(u.role || '');
    if (!require('./roles').roleIn(u, ['admin', 'executive', 'ops_mgr'])) throw forbid('اعتماد مبلغ العطلة للإدارة ومدير التشغيل.');
    const b = (await readBody(req, 4000)) || {};
    try {
      if (p[3] === 'approve') return send(res, 200, approveFee({ op: p[1], egp: (b.amount_egp != null ? b.amount_egp : b.egp), user: u, ip })), true;
      return send(res, 200, rejectFee({ op: p[1], reason: b.reason, user: u, ip })), true;
    } catch (e) { if (e.status === 404) throw nf(e.message); throw bad(e.message); }
  }
  // الستاف: /api/ops/<op>/dwell-discount
  if (p[0] === 'ops' && p[1] && p[2] === 'dwell-discount' && method === 'POST') {
    const role = String(u.role || '');
    if (!require('./roles').roleIn(u, ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr'])) throw forbid('الخصم على العطلة من التشغيل أو المحاسبة. كلّمهم يعملوه.');
    const b = (await readBody(req, 4000)) || {};
    try { return send(res, 200, applyDiscount({ op: p[1], egp: b.discount_egp, pct: b.discount_pct, reason: b.discount_reason, user: u, ip })), true; }
    catch (e) { if (e.status === 404) throw nf(e.message); throw bad(e.message); }
  }
  // العميل: /api/portal/ops/<op>/dwell  و  /dwell-ack
  if (p[0] === 'portal' && p[1] === 'ops' && p[2] && (p[3] === 'dwell' || p[3] === 'dwell-ack' || p[3] === 'dwell-report')) {
    const o = opRow(p[2]); if (!o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وأعد الإرسال.');
    if (!clientOwns(u, o)) throw forbid('هذه النقلة ليست على حسابك. افتح «رحلاتي» واختر نقلة من القائمة.');
    if (p[3] === 'dwell' && method === 'GET') return send(res, 200, view(o)), true;
    // 2026-12-19: تأكيد العميل لكل علامة اتشال نهائيًا — المسار بقى بلاغ على مرحلة
    if (p[3] === 'dwell-ack' && method === 'POST') return send(res, 410, { error: 'تأكيد العميل لكل علامة اتلغى. لو عندك خلاف على مرحلة، ابعت بلاغ على المرحلة دي من نفس الشاشة.', error_en: 'Client confirmation per mark was removed. File a report on the stage instead.', code: 'DWELL_ACK_REMOVED' }), true;
    if (p[3] === 'dwell-report' && method === 'POST') {
      const b = (await readBody(req, 4000)) || {};
      try { return send(res, 200, report({ op: o.code, stage: b.stage, note: b.note, user: u, ip })), true; }
      catch (e) { if (e.status === 409) return send(res, 409, { error: e.message, error_en: ET.en(e.message), code: 'DWELL_REPORT_CONFLICT', stage: e.stage || null }), true; if (e.status === 404) throw nf(e.message); throw bad(e.message); }
    }
  }
  return false;
}

// 2026-12-15 (طلب محمد): خصم على بند العطلة — مبلغ أو نسبة (واحد بس)، بسبب إجباري، والإجمالي مايقلبش سالب
function applyDiscount({ op, egp, pct, reason, user, ip }) {
  ensure();
  const o = opRow(op); if (!o) { const e = new Error('النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وأعد الإرسال.'); e.status = 404; throw e; }
  const hasEgp = egp != null && String(egp).trim() !== '';
  const hasPct = pct != null && String(pct).trim() !== '';
  if (hasEgp && hasPct) { const e = new Error('اختر واحدًا فقط: مبلغًا (discount_egp) أو نسبة (discount_pct) — لا الاثنين معًا.'); e.status = 400; throw e; }
  if (!hasEgp && !hasPct) { const e = new Error('اكتب مبلغ الخصم (discount_egp) أو نسبته (discount_pct)، وبعدها ابعت تاني.'); e.status = 400; throw e; }
  const why = String(reason || '').trim();
  if (!why) { const e = new Error('السبب إجباري مع أي خصم. اكتب discount_reason وابعت تاني.'); e.status = 400; throw e; }
  const vE = hasEgp ? Number(String(egp).replace(/[,\s]/g, '')) : null;
  const vP = hasPct ? Number(String(pct).replace(/[,\s]/g, '')) : null;
  if (hasEgp && (!(vE > 0) || vE > 1e7)) { const e = new Error('مبلغ الخصم يجب أن يكون أكبر من صفر وأقل من ١٠ ملايين — عدّله وأرسل مرة أخرى.'); e.status = 400; throw e; }
  if (hasPct && (!(vP > 0) || vP > 100)) { const e = new Error('نسبة الخصم يجب أن تكون بين ١ و١٠٠ — عدّلها وأرسل مرة أخرى.'); e.status = 400; throw e; }
  const before = compute(o);
  const at = now();
  // 2026-12-17 (أمر main): العمود يخزّن المطبّق مش المطلوب — المطلوب يفضل في تفاصيل التدقيق بس
  const _cap = round2(before.fee_before_discount);
  const appliedEgp = hasEgp ? Math.min(round2(vE), _cap) : Math.min(round2(_cap * vP / 100), _cap);
  D.db.prepare('UPDATE operations SET dwell_discount_egp=?, dwell_discount_pct=?, dwell_discount_reason=?, dwell_discount_by=?, dwell_discount_at=? WHERE code=?')
    .run(hasEgp ? appliedEgp : null, hasPct ? round2(vP) : null, why.slice(0, 300), user.username, at, o.code);
  const fresh = opRow(o.code); const m = compute(fresh);
  try { AL.log({ surface: 'api', role: user.role, ip: ip || '-', action: 'dwell_discount', entity: 'operations', entity_id: o.code, before: { fee: before.fee_before_discount, discount: before.discount_egp }, after: { discount_egp: m.discount_egp, pct: m.discount_pct, fee_before: m.fee_before_discount, fee_after: m.fee_after_discount, reason: why.slice(0, 120), by: user.username }, detail: 'خصم عطلة على النقلة ' + o.code, username: user.username, request_id: 'dwelldisc-' + o.code }); } catch (e) {}
  // 2026-12-17 (طلب main): الخصم يدخل جدول audit كمان، مش الأكشن لوج بس
  try { D.audit(user.username, 'dwell_discount', 'operations', o.code, { fee_before: before.fee_before_discount, discount_before: before.discount_egp, discount_egp: m.discount_egp, discount_pct: m.discount_pct, fee_after: m.fee_after_discount, reason: why.slice(0, 200), requested_egp: hasEgp ? round2(vE) : null, requested_pct: hasPct ? round2(vP) : null }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return Object.assign({ ok: true }, view(fresh));
}

// ============================================================================
// 2026-12-25 (قرار محمد ٣:١٧م · «أ بالمراجعة»): مبلغ العطلة يدخل سطر في فاتورة النقلة
//   **بس بعد موافقة الأدمن على المبلغ**. قبل الموافقة: مش في الفاتورة.
//   والاعتماد بيتثبّت رقمًا (dwell_fee_approved_egp) — تسجيل علامة تانية مش بيغيّره
//   ولا بيعمل خصم مكرر. (الفحص: test/dwell-fee-approval.test.cjs)
// ============================================================================
const FEE_WAIT = 'بانتظار الاعتماد', FEE_OK = 'معتمد', FEE_NO = 'مرفوض';

function feeProposal(o) {
  const m = compute(o || {});
  return { computed_egp: m.fee_egp, blocks: m.billable_blocks, block_fee_egp: m.block_fee_egp, state: m.state,
    review: String((o && o.dwell_fee_review) || '') || null,
    approved_egp: o && o.dwell_fee_approved_egp != null ? round2(Number(o.dwell_fee_approved_egp)) : null };
}

function approveFee({ op, egp, user, ip }) {
  ensure();
  const o = opRow(op); if (!o) { const e = new Error('النقلة غير موجودة.'); e.status = 404; throw e; }
  const m = compute(o);
  const raw = egp == null ? '' : String(egp).replace(/[,\s]/g, '');
  const asked = raw === '' ? round2(m.fee_egp) : round2(Number(raw));
  if (!Number.isFinite(asked) || !(asked > 0)) { const e = new Error('مفيش مبلغ عطلة تعتمده: العطلة مش محسوبة أو المبلغ صفر. لو المبلغ مكتوب يدويًا ابعته في amount_egp.'); e.status = 400; throw e; }
  if (asked > 1e7) { const e = new Error('المبلغ أكبر من ١٠ ملايين — راجعه.'); e.status = 400; throw e; }
  const at = now();
  D.db.prepare('UPDATE operations SET dwell_fee_review=?, dwell_fee_approved_egp=?, dwell_fee_approved_by=?, dwell_fee_approved_at=? WHERE code=?')
    .run(FEE_OK, asked, user.username, at, o.code);
  try { AL.log({ surface: 'api', role: user.role, ip: ip || '-', action: 'dwell_fee_approve', entity: 'operations', entity_id: o.code, before: { review: o.dwell_fee_review || null, approved: o.dwell_fee_approved_egp == null ? null : Number(o.dwell_fee_approved_egp) }, after: { review: FEE_OK, approved_egp: asked, computed_egp: m.fee_egp }, detail: 'اعتماد مبلغ العطلة' }); } catch (e) {}
  try { D.audit(user.username, 'dwell_fee_approve', 'operations', o.code, { approved_egp: asked, computed_egp: m.fee_egp, blocks: m.billable_blocks, at }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, review: FEE_OK, approved_egp: asked, computed_egp: m.fee_egp, blocks: m.billable_blocks, at };
}

function rejectFee({ op, reason, user, ip }) {
  ensure();
  const o = opRow(op); if (!o) { const e = new Error('النقلة غير موجودة.'); e.status = 404; throw e; }
  const why = String(reason || '').trim();
  if (!why) { const e = new Error('سبب الرفض إجباري.'); e.status = 400; throw e; }
  const at = now();
  D.db.prepare('UPDATE operations SET dwell_fee_review=?, dwell_fee_approved_egp=NULL, dwell_fee_approved_by=?, dwell_fee_approved_at=? WHERE code=?')
    .run(FEE_NO, user.username, at, o.code);
  try { AL.log({ surface: 'api', role: user.role, ip: ip || '-', action: 'dwell_fee_reject', entity: 'operations', entity_id: o.code, before: { review: o.dwell_fee_review || null }, after: { review: FEE_NO, reason: why.slice(0, 300) }, detail: 'رفض مبلغ العطلة' }); } catch (e) {}
  try { D.audit(user.username, 'dwell_fee_reject', 'operations', o.code, { reason: why.slice(0, 300), at }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, review: FEE_NO, approved_egp: null, reason: why };
}

function feeInvoiceLine(o) {
  if (String((o && o.dwell_fee_review) || '') !== FEE_OK) return null;
  const amt = o && o.dwell_fee_approved_egp != null ? round2(Number(o.dwell_fee_approved_egp)) : 0;
  if (!(amt > 0)) return null;
  const m = compute(o || {});
  const blocks = m.billable_blocks || 0;
  // قرار محمد ٢٥ ديسمبر (DWELL-FEE-APPROVAL): مبلغ العطلة مايدخلش الفاتورة غير بعد اعتماد الأدمن للمبلغ.
  // الوصف بيعرض **المبلغ المعتمد** نفسه، وعدد البلوكات معلومة جانبية — مش ضرب (كان بيكتب «٣ بلوك × ٥٠٠»
  // والإجمالي ٧٠٠، فالعميل كان بيقرا ضربة حساب مالهاش علاقة باللي بيدفعه).
  return { description: 'عطلة — ' + blocks + ' بلوك (مبلغ معتمد ' + amt + ' ج)', qty: blocks || 1, unit: 'بلوك',
    unit_price: blocks > 0 ? round2(amt / blocks) : amt, line_total: amt, amount: amt, approved: true };
}

module.exports = { ensure, route, record, report, view, driverView, driverDet, driverHours, compute, cfg, placeBlockCfg, invoiceLines, applyDiscount, STAGES, LABEL, FLAG_MIN,
  feeProposal, approveFee, rejectFee, feeInvoiceLine, FEE_WAIT, FEE_OK, FEE_NO };
