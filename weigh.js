'use strict';
// weigh.js — الميزان هو الحكم (2026-12-15، قرار محمد):
// • الوزن المعتمد = مجموع net لكل الأجزاء (side=load / side=unload) — لا آخر جزء.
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
    ['scale_dispute_state', 'TEXT'], ['scale_driver_note', 'TEXT'], ['scale_driver_at', 'TEXT'], ['scale_driver_by', 'TEXT'],
    // DRV-WEIGHT-PENDING (قرار محمد ٢٨ ديسمبر ٢٠٢٦ — «ب»): وزن السواق في أعمدة مستقلة، والحالة pending
    // لحد ما التشغيل يأكد. مفيش جزء وزن بيتكتب من وزن السواق قبل التأكيد.
    ['drv_weight', 'REAL'], ['drv_weight_at', 'TEXT'], ['drv_weight_by', 'TEXT'], ['drv_weight_state', 'TEXT']];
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

// ---------------------------------------------------------------------------
// DRV-WEIGHT-PENDING (قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main — قرار «ب»)
// السواق يكتب الوزن اللي شافه → drv_weight (كيلوجرام) + الحالة pending.
// **الوزن المعتمد = مجموع weigh_parts**، فوزن السواق مايغيّرش totals() ولا weight_diff
// غير لما التشغيل يأكد: ساعتها بيتحول لصف جزء مستقل (mode='driver_confirmed') زي مسار تذكرة الميزان.
// الفرض على السيرفر مش على الشاشة: كل حساب الفرق بيقرا الأجزاء، ومفيش جزء قبل التأكيد.
// ---------------------------------------------------------------------------
const DRV_STATES = ['pending', 'confirmed', 'rejected'];
const DRV_OPS_ROLES = ['operations', 'ops_mgr', 'admin', 'executive'];
function drvErr(status, msg, en) { const e = new Error(msg); e.status = status; if (en) e.en = en; return e; }

function driverWeight({ op: opCode, tons, kg, user }) {
  ensure();
  const o = opOf(opCode); if (!o) throw drvErr(404, 'النقلة غير موجودة. راجع كود النقلة من «رحلاتي».', 'Trip not found. Check the trip code in My Trips.');
  const t = ensureTicket(opCode); if (!t) throw drvErr(409, 'لا تذكرة ميزان على هذه النقلة. سجّل الوزن من شاشة الميزان أولًا.', 'No weigh ticket on this trip yet.');
  if (String(t.drv_weight_state || '') === 'confirmed') throw drvErr(409, 'الوزن ده اتأكد من التشغيل — التصحيح بأمر تصحيح مسجّل بسبب، مش بتعديل من التطبيق.', 'This weight is already confirmed by operations. Corrections need a recorded reason.');
  // num('') بيرجّع 0 مش null، فالحقل الفاضي لازم يتعامل كغايب قبل التحويل
  const _has = (v) => v !== null && v !== undefined && String(v).trim() !== '';
  let k = _has(kg) ? num(kg) : null;
  if (k == null) { const tn = _has(tons) ? num(tons) : null; k = tn == null ? null : r2(tn * 1000); }
  if (!(k > 0)) throw drvErr(400, 'اكتب الوزن المستلم — رقم أكبر من صفر (tons بالطن أو kg بالكيلوجرام).', 'Enter the received weight — a number above zero (tons, or kg).');
  const at = now();
  D.db.prepare("UPDATE weigh_tickets SET drv_weight=?, drv_weight_at=?, drv_weight_by=?, drv_weight_state='pending', updated_at=? WHERE id=?")
    .run(r2(k), at, String((user && user.username) || ''), at, t.id);
  try { AL.log({ surface: 'api', role: (user && user.role) || 'driver', ip: '-', action: 'drv_weight_submit', entity: 'weigh_tickets', entity_id: String(t.id), before: { drv_weight: t.drv_weight || null, state: t.drv_weight_state || null }, after: { drv_weight_kg: r2(k), state: 'pending' }, detail: 'وزن مستلم من السواق على النقلة ' + o.code + ' — مستني تأكيد التشغيل', username: user && user.username, request_id: 'drvw-' + t.id }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  const tot = totals(o.code);
  return { ok: true, op: o.code, drv_weight_kg: r2(k), drv_weight_state: 'pending', counted: false, effective_net_kg: tot.load_kg, message: 'الوزن اتسجل ومستني تأكيد التشغيل. الوزن المعتمد ما زال ' + r2(tot.load_kg / 1000) + ' طن لحد ما يتأكد.' };
}

function decideDriverWeight({ op: opCode, ok, note, user }) {
  ensure();
  const o = opOf(opCode); if (!o) throw drvErr(404, 'النقلة غير موجودة.', 'Trip not found.');
  const t = ensureTicket(opCode); if (!t) throw drvErr(404, 'لا تذكرة ميزان على هذه النقلة.', 'No weigh ticket on this trip.');
  const role = String((user && user.role) || '');
  if (DRV_OPS_ROLES.indexOf(role) < 0) throw drvErr(403, 'تأكيد وزن السواق من حق التشغيل بس.', 'Only operations may confirm the driver weight.');
  if (String(t.drv_weight_state || '') !== 'pending') throw drvErr(409, 'مفيش وزن سواق مستني قرار على النقلة دي.', 'No driver weight is waiting for a decision.');
  const at = now();
  const before = { state: 'pending', load_kg: Number(t.load_weight) || 0, drv_weight: Number(t.drv_weight) || 0 };
  if (ok) {
    // التأكيد = صف جزء مستقل بالفرق، فمجموع الأجزاء يساوي وزن السواق (نفس مسار قبول تذكرة الميزان)
    const delta = r2(Number(t.drv_weight) - totals(o.code).load_kg);
    const seq = partsOf(o.code, 'load').length + 1;
    D.db.prepare('INSERT INTO weigh_parts(operation,side,seq,gross,tare,net,photo,at,by,created_at,mode) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(o.code, 'load', seq, null, null, delta, null, at, 'driver+ops', now(), 'driver_confirmed');
  }
  D.db.prepare('UPDATE weigh_tickets SET drv_weight_state=?, updated_at=? WHERE id=?').run(ok ? 'confirmed' : 'rejected', at, t.id);
  const after = syncTicket(o.code);
  try { AL.log({ surface: 'api', role: role || '-', ip: '-', action: ok ? 'drv_weight_confirm' : 'drv_weight_reject', entity: 'weigh_tickets', entity_id: String(t.id), before: before, after: { state: ok ? 'confirmed' : 'rejected', load_kg: after ? after.load_weight : null, note: String(note || '').slice(0, 120) }, detail: 'قرار التشغيل على وزن السواق — النقلة ' + o.code, username: user && user.username, request_id: 'drvwd-' + t.id }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  const tot = totals(o.code);
  try { require('./chat').sys(o.code, ok ? ('التشغيل أكد وزن السواق. الوزن المعتمد بقى ' + r2(tot.load_kg / 1000) + ' طن.') : ('التشغيل رفض وزن السواق' + (String(note || '').trim() ? ' (' + String(note).trim().slice(0, 120) + ')' : '') + '. الوزن المعتمد ما زال ' + r2(tot.load_kg / 1000) + ' طن.')); } catch (e) {}
  return { ok: true, op: o.code, drv_weight_state: ok ? 'confirmed' : 'rejected', effective_net_kg: tot.load_kg, counted: !!ok, message: ok ? ('اتأكد. الوزن المعتمد بقى ' + r2(tot.load_kg / 1000) + ' طن.') : ('اترفض. الوزن المعتمد ما زال ' + r2(tot.load_kg / 1000) + ' طن.') };
}

// وقت الوزن يجب أن يكون بعد انتهاء التحميل من العطلة
function loadDoneAt(op) {
  try { const d = op && op.dwell_json ? JSON.parse(op.dwell_json) : null; const m = d && d.marks && d.marks.load_done; return m ? m.at : null; } catch (e) { return null; }
}
function checkTiming(op, side, at) {
  if (String(side) !== 'load') return { ok: true };
  const done = loadDoneAt(op);
  if (!done) return { ok: true, warn: 'لا علامة «خلصت التحميل» على النقلة، فالوقت غير مؤكد.' };
  if (Date.parse(at) < Date.parse(done)) {
    const e = new Error('وزن التحميل مسجل قبل أن ينتهي التحميل (خلاص التحميل ' + done + '، الوزن ' + at + '). سجّل خلاص التحميل من شاشة العطلة، ثم سجّل الوزن.');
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
  if (tr == null || tr < 0) { const e = Object.assign(new Error('اكتب الفارغ بالكيلوجرام (tare) — صفر إن لم يكن معروفًا.'), { en: 'Enter the tare weight in kg (zero if unknown).' }); e.status = 400; throw e; }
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
  try { require('./chat').sys(o.code, 'اتسجل وزن ' + SIDES[sd] + ' #' + seq + ': صافي ' + r2(net / 1000) + ' طن. إجمالي ' + SIDES[sd] + ' بقى ' + r2((sd === 'load' ? totals(o.code).load_kg : totals(o.code).unload_kg) / 1000) + ' طن. الخطوة القادمة: ' + (sd === 'load' ? 'كمّل باقي أجزاء التحميل أو سجّل التفريغ لما توصل.' : 'راجع فرق الوزن واقفل النقلة من شاشة التشغيل.')); } catch (e) {}
  return { ok: true, part_id: id, side: sd, seq, net_kg: net, totals: totals(o.code), warn: tm.warn || null, ticket: t };
}

// الحد القانوني (2026-12-15، قرار محمد): الأساس = الوزن الإجمالي (فارغ + حمولة)، والحد من تركيبة المحاور
// ← رخصة العربية ← نوع العربية. العربيات الخفيفة حدها الوزن الإجمالي في الرخصة. لا حد = قفل، لا سماح.
const LIGHT_TYPES = ['دينا', 'نقل ربع', 'ديل', 'جامبو', 'جامبو NPR 7000', 'جامبو NQR 8000', 'جامبو QMR 5200'];
const NO_LIMIT_EXEMPT = ['رأس', 'ونش / رافعة', 'أخرى'];
function isLightType(name) { const n = String(name || '').trim(); return LIGHT_TYPES.some((t) => n === t || n.indexOf(t) === 0); }
function legalLimit(o, S, M) {
  let tr = null;
  try { tr = D.db.prepare('SELECT code,gross_kg,empty_kg,type,axle_config FROM trucks WHERE code=?').get(String((o && o.truck) || '')); } catch (e) { tr = null; }
  const typeName = String((tr && tr.type) || (o && o.truck_type) || '').trim();
  const light = isLightType(typeName);
  let sp = null; try { sp = (M.truckSpecs(S.lists) || {})[typeName] || null; } catch (e) { sp = null; }
  // 2026-12-15 (قرار محمد عبر main): الوزن الفارغ الافتراضي — تريلا/جرار ٢٢٠٠٠، جامبو ٣٠٠٠. الجامبو ليس تقديرًا: قرار.
  const DEFAULT_EMPTY = [['تريلا', 22000], ['جرار', 22000], ['جامبو', 3000]];
  const defaultEmpty = (name) => { const t = String(name || '').trim(); for (const [k, v] of DEFAULT_EMPTY) if (t.indexOf(k) >= 0) return v; return null; };
  let empty = null, empty_src = null;
  if (tr && Number(tr.empty_kg) > 0) { empty = Number(tr.empty_kg); empty_src = 'truck'; }
  else if (sp && Number(sp.empty_kg) > 0) { empty = Number(sp.empty_kg); empty_src = 'type_spec'; }
  else { const _d = defaultEmpty(typeName); if (_d) { empty = _d; empty_src = 'default'; } }
  let gross = null, src = null, cfg = null;
  try {
    const AX = require('./axleload');
    if (tr && tr.axle_config) { const c = AX.resolve(tr.axle_config); if (c) { const tons = c.effective_tons != null ? c.effective_tons : c.printed_tons; if (Number(tons) > 0) { gross = Math.round(Number(tons) * 1000); src = 'axle_config'; cfg = c.code; } } }
  } catch (e) {}
  if (!gross && tr && Number(tr.gross_kg) > 0) { gross = Math.round(Number(tr.gross_kg)); src = 'truck_license'; }
  if (!gross && !light && sp && Number(sp.gross_kg) > 0) { gross = Number(sp.gross_kg); src = 'truck_type_spec'; }
  return { gross_kg: gross, empty_kg: empty, empty_source: empty_src, basis_src: src, axle_config: cfg, type_name: typeName, is_light: light, has_spec_gross: !!(sp && Number(sp.gross_kg) > 0) };
}

function typeCovered(name, S) {
  const t = String(name || '').trim();
  const types = (S && S.lists && S.lists.truck_types) || [];
  return types.indexOf(t) >= 0 && NO_LIMIT_EXEMPT.indexOf(t) < 0;
}

function _limitCheck(opCode) {
  const o = opOf(opCode); if (!o) return null;
  // 2026-12-15 (قرار main): قفل «النوع غير معرّف» يتحكم فيه docs_gate_enforce — الافتراضي مفتوح (تحذير فقط)
  const _ENF = (() => { try { return require('./docsgate').enforce(); } catch (e) { return false; } })();
  //   2026-12-15 (قرار main): بوابة الوزن على المركبات العاملة فقط — 414 مركبة ورق لا توقف النظام
  const _ACTIVE = (() => { try {
    const t = String((o && o.truck) || ''); if (!t) return false;
    const cut = require('./dzday').addDays(require('./dzday').today(), -90);
    const open = D.db.prepare("SELECT 1 FROM operations WHERE truck=? AND CAST(COALESCE(is_test,0) AS REAL)=0 AND status NOT IN ('تم التسليم','مقفلة مالياً','ملغاة') LIMIT 1").get(t);
    if (open) return true;
    // WEIGH-CANCELED-FILTER (٢٢ ديسمبر ٢٠٢٦): النقلة الملغاة مش موجودة.
    //   الاستعلام ده كان بيعد العربية «شغالة» لو عندها أي نقلة خلال ٩٠ يوم من غير فلتر حالة،
    //   فنقلة ملغاة كانت بتخلي بوابة الوزن تشتغل على عربية واقفة. الملغاة بتتعدّاها بالاسم الصريح.
    const recent = D.db.prepare("SELECT 1 FROM operations WHERE truck=? AND CAST(COALESCE(is_test,0) AS REAL)=0 AND COALESCE(status,'')<>'ملغاة' AND COALESCE(delivery_date,start_date)>=? LIMIT 1").get(t, cut);
    return !!recent;
  } catch (e) { return false; } })();
  const t = totals(opCode);
  const loadKg = t.load_kg; if (!(loadKg > 0)) return { ok: true, band: 'no_weight', blocked: false, why: 'لا وزن تحميل مسجل بعد.', why_en: 'No load weight recorded yet.' };
  // DEF-392 (BR-06 — قرار محمد ٣١ ديسمبر ٢٠٢٦ عبر main): سقف الحمولة الصافية ٤٠ طن.
  //   كان مش معرّف ولا مطبّق: بوابة الوزن كانت بتقيس الإجمالي على المحاور بس، فحمولة ٣٩ طن صافي
  //   على تريلا تركيبتها كبيرة كانت بتعدّي. ده سقف مطلق على البضاعة لوحدها، مستقل عن تركيبة المحاور.
  //   النقلة التيست: تنبيه مش قفل (نفس عُرف بوابة المستندات) — عشان بيانات QA ماتقفلش الشغل.
  const netMax = (() => { try { return require('./meta').maxNetPayloadKg(D.getSettings() || {}); } catch (e) { return 40000; } })();
  if (loadKg > netMax) {
    const isTest = Number((o && o.is_test) || 0) === 1;
    const over = r2(loadKg - netMax);
    return { ok: false, band: 'net_over', blocked: !isTest, net_limit_kg: netMax, net_kg: loadKg, net_over_kg: over,
      load_kg: loadKg, basis: 'net_payload_cap', verified: true, allowed_basis: 'BR-06',
      message: 'الحمولة الصافية ' + r2(loadKg / 1000) + ' طن والحد الأقصى للبضاعة ' + r2(netMax / 1000) + ' طن (BR-06) — زيادة ' + r2(over / 1000) + ' طن. ' + (isTest ? 'حساب تجريبي: تنبيه وليس قفلًا.' : 'النقلة مقفولة لحد ما الحمولة تتقلّل أو تتقسّم على عربية تانية.'),
      message_en: 'Net payload ' + r2(loadKg / 1000) + ' t exceeds the ' + r2(netMax / 1000) + ' t maximum cargo cap (BR-06) by ' + r2(over / 1000) + ' t. ' + (isTest ? '(test account: warning only)' : 'The trip is blocked until the load is reduced or split across another truck.') };
  }
  const S = D.getSettings() || {};
  const M = require('./meta');
  const L = legalLimit(o, S, M);
  const truckTxt = L.type_name ? ' (' + L.type_name + ')' : '';
  const known = typeCovered(L.type_name, S);
  const missing = [];
  if (!L.gross_kg) missing.push('axle_config');
  if (!(L.empty_kg > 0)) missing.push('empty_kg');
  // (أ) نوع غير معروف للنظام = عيب كود → قفل. (ب) عربية معروفة وناقصة داتا = الفعل ماشٍ، لكن لا «قانوني» ولا غرامة.
  if (!known) return { ok: !(_ENF && _ACTIVE), band: 'no_legal_limit', net_limit_kg: netMax, net_over_kg: 0, blocked: _ENF && _ACTIVE, enforce: _ENF, active_truck: _ACTIVE, verified: false, basis: 'no_legal_limit', allowed_basis: null, load_kg: loadKg, missing: missing,
    message: 'النوع «' + (L.type_name || 'غير محدد') + '» غير معرّف بحد قانوني في النظام' + truckTxt + '. لن نقول إن الوزن سليم بدون حد. راجع نوع العربية أو اختر تركيبة المحاور.' + (_ENF ? (_ACTIVE ? '' : ' (العربية غير شغالة في آخر ٩٠ يوم — الوزن مسجل، والبيانات تُملأ وقت التسجيل.)') : ' (تنبيه: بوابة المستندات مقفولة — الوزن مسجل، لكن التحقق من الحد غير مفعّل.)'),
    message_en: 'This truck type has no legal limit defined in the system, so the load cannot be approved. Review the truck type or set an axle configuration.' + (_ENF ? (_ACTIVE ? '' : ' (The truck has not run in the last 90 days — the weight is recorded and the data can be completed at registration.)') : ' (Note: the documents gate is off — the weight is recorded but the limit is not enforced.)') };
  if (missing.length) return { ok: true, band: 'unverified', net_limit_kg: netMax, net_over_kg: 0, blocked: false, verified: false, basis: 'incomplete_data', allowed_basis: L.basis_src, load_kg: loadKg, missing: missing, fee_egp: 0,
    message: 'لا نستطيع التحقق من الحد — بيانات العربية ناقصة (' + (missing.indexOf('axle_config') >= 0 ? 'تركيبة المحاور' : '') + (missing.length === 2 ? ' و' : '') + (missing.indexOf('empty_kg') >= 0 ? 'الوزن الفارغ' : '') + '). سجّلها من «أسطولي» لتعمل المقارنة. ولا غرامة محسوبة على وزن غير متحقق منه.',
    message_en: 'The limit cannot be verified because the truck data is incomplete (' + (missing.indexOf('axle_config') >= 0 ? 'axle configuration' : '') + (missing.length === 2 ? ' and ' : '') + (missing.indexOf('empty_kg') >= 0 ? 'empty weight' : '') + '). Record them in My Fleet so the comparison works. No fee is computed on an unverified weight.' };
  //   محرّك واحد: axleload.assess هو الذي يحدد السلّم والغرامة. لا حساب آخر هنا.
  const AX = require('./axleload');
  const grossKg = r2(L.empty_kg + loadKg);
  const allowedKg = r2(L.gross_kg - L.empty_kg);
  const A = AX.assess(Math.round(grossKg * 1000), Math.round(L.gross_kg * 1000));
  const tolPct = A.allow_pct, freePct = A.grace_pct, feePerTon = A.fee_per_ton;
  const overKg = A.over_kg, overPct = A.over_pct, maxKg = Math.round(A.block_limit_kg);
  const overTons = A.over_tons;
  const freeTons = r2((A.grace_limit_kg - A.limit_kg) / 1000);
  const paidTons = A.band === 'fine' ? A.fine_tons : 0;
  const fee = A.fee_egp;
  const band = A.band;
  const head = 'الإجمالي ' + r2(grossKg / 1000) + ' طن (فارغ ' + r2(L.empty_kg / 1000) + ' + حمولة ' + r2(loadKg / 1000) + ') والحد ' + r2(L.gross_kg / 1000) + ' طن';
  let message, messageEn;
  if (band === 'ok') { message = head + ' — داخل الحد. الحمولة المسموحة ' + r2(allowedKg / 1000) + ' طن.'; messageEn = 'Gross ' + r2(grossKg / 1000) + ' t within the ' + r2(L.gross_kg / 1000) + ' t limit. Allowed cargo ' + r2(allowedKg / 1000) + ' t.'; }
  else if (band === 'grace') { message = head + ' — زيادة ' + overPct + '% لحد ' + freePct + '%: مسموح بدون غرامة.'; messageEn = 'Gross over the limit by ' + overPct + '%, within the ' + freePct + '% free band: allowed with no fee.'; }
  else if (band === 'fine') { message = head + ' — زيادة ' + overPct + '%. المستحق ' + feePerTon + ' جنيه × ' + paidTons + ' طن = ' + fee + ' جنيه. ادفع الفرق أو قلّل الحمولة.'; messageEn = 'Gross over the limit by ' + overPct + '%. Fee ' + feePerTon + ' EGP x ' + paidTons + ' t = ' + fee + ' EGP. Pay the difference or reduce the load.'; }
  else { message = head + ' — زيادة ' + overPct + '% فوق السقف المسموح (' + tolPct + '%): ممنوع التحرك. قلّل الحمولة أو قسّمها على عربية تانية.'; messageEn = 'Gross over the limit by ' + overPct + '%, above the ' + tolPct + '% ceiling: not allowed to move. Reduce the load or split it across trucks.'; }
  return { ok: !(overKg > 0), band, blocked: band === 'block', verified: true, basis: 'gross_vehicle_weight', allowed_basis: L.basis_src, axle_config: L.axle_config, is_light: L.is_light,
    load_kg: loadKg, net_limit_kg: netMax, net_over_kg: 0, empty_kg: L.empty_kg, empty_source: L.empty_source, gross_kg: grossKg, gross_allowed_kg: L.gross_kg, allowed_kg: allowedKg, max_allowed_kg: maxKg,
    over_kg: overKg, over_pct: overPct, over_tons: overTons, free_tons: freeTons, paid_tons: paidTons, fee_egp: fee, fee_per_ton: feePerTon, tolerance_pct: tolPct, free_pct: freePct, message, message_en: messageEn };
}

// 2026-12-15 (قرار main): بوابة المستندات — العربية التي مستنداتها ناقصة تخرج verified:false دائمًا،
// والنقلة الحقيقية (لا تيست) تُقفل. التحذير وحده مرفوض: وزن مبني على رخصة غير موجودة ليس وزنًا متحققًا منه.
function limitCheck(opCode) {
  const r = _limitCheck(opCode);
  try {
    const o = opOf(opCode) || {};
    const G = require('./docsgate');
    const st = G.stateOf(o.truck);
    if (r && st.status_code !== 'doc_ok') {
      const isTest = Number(o.is_test || 0) === 1;
      const enforce = G.enforce();
      r.docs = st;
      r.docs_incomplete = true;
      r.docs_status_code = st.status_code;
      r.docs_label = st.label;
      r.docs_gate_enforce = enforce;
      r.verified = false;
      const blocks = enforce && !isTest;
      r.would_block = !isTest;
      if (blocks) { r.ok = false; r.blocked = true; r.band = 'docs_incomplete'; }
      const why = st.status_code === 'no_doc'
        ? 'لا مستند رخصة مرفوع للعربية — الوزن غير متحقق منه.'
        : 'مستند الرخصة مرفوع بس بياناتها ناقصة (' + st.missing_fields.map((f) => f.ar).join('، ') + ') — الوزن غير متحقق منه.';
      const whyEn = st.status_code === 'no_doc'
        ? 'No vehicle licence document on file, so the weight is unverified.'
        : 'The licence document is on file but its data is incomplete (' + st.missing_fields.map((f) => f.en).join(', ') + '), so the weight is unverified.';
      const tailAr = blocks ? ' النقلة مقفولة لحد ما المستند وبياناته يكتملوا.' : isTest ? ' (حساب تجريبي: تنبيه وليس قفلًا)' : ' (تنبيه: بوابة المستندات في وضع التحذير — ستمر النقلة، لكن الوزن غير متحقق منه.)';
      const tailEn = blocks ? ' The trip is blocked until the document and its data are complete.' : isTest ? ' (test account: warning only)' : ' (Warning: the documents gate is in warning mode, the trip still passes but the weight is unverified.)';
      r.message = (r.message ? r.message + ' ' : '') + why + tailAr;
      r.message_en = (r.message_en ? r.message_en + ' ' : '') + whyEn + tailEn;
    }
  } catch (e) { }
  return r;
}

// اقتراح العميل لوزن تاني
function propose({ op: opCode, net_kg, reason, photo, user }) {
  ensure();
  const o = opOf(opCode); if (!o) { const e = Object.assign(new Error('النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وأعد الإرسال.'), { en: 'Trip not found. Check the trip code in My Trips and send again.' }); e.status = 404; throw e; }
  const t = ensureTicket(opCode); if (!t) { const e = new Error('لا تذكرة ميزان على هذه النقلة بعد. سجّل الوزن أولًا من تطبيق السواق، ثم اقترح التعديل.'); e.status = 409; throw e; }
  const kg = num(net_kg);
  if (!(kg > 0)) { const e = Object.assign(new Error('اكتب الوزن المقترح بالكيلوجرام (scale_proposed_net_kg) — رقم أكبر من صفر.'), { en: 'Enter the proposed weight in kg (scale_proposed_net_kg, above zero).' }); e.status = 400; throw e; }
  const why = String(reason || '').trim();
  if (!why) { const e = Object.assign(new Error('اكتب سبب التعديل (scale_proposed_reason) — وبدون سبب لا مراجعة.'), { en: 'Enter the reason for the change (scale_proposed_reason) — no reason, no review.' }); e.status = 400; throw e; }
  if (t.scale_dispute_state === 'pending_driver') { const e = new Error('يوجد اقتراح بانتظار قرار السائق بالفعل. انتظر ردّه أو كلّم العمليات.'); e.status = 409; throw e; }
  D.db.prepare("UPDATE weigh_tickets SET scale_proposed_net_kg=?, scale_proposed_by=?, scale_proposed_reason=?, scale_proposed_photo=?, scale_dispute_state='pending_driver', updated_at=? WHERE id=?")
    .run(r2(kg), user.username, why.slice(0, 300), photo || null, now(), t.id);
  try { AL.log({ surface: 'api', role: user.role, ip: '-', action: 'scale_propose', entity: 'weigh_tickets', entity_id: String(t.id), before: { state: t.scale_dispute_state || 'none' }, after: { proposed_kg: r2(kg), reason: why.slice(0, 120), state: 'pending_driver' }, detail: 'اقتراح وزن من العميل على النقلة ' + o.code, username: user.username, request_id: 'scalep-' + t.id }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  try { require('./chat').sys(o.code, 'العميل اعترض على الوزن واقترح ' + r2(kg / 1000) + ' طن، والسبب: ' + why.slice(0, 120) + '. الخطوة القادمة: السواق يرد بالقبول أو الرفض من شاشة الميزان.'); } catch (e) {}
  return { ok: true, op: o.code, state: 'pending_driver', proposed_net_kg: r2(kg), effective_net_kg: totals(o.code).load_kg, message: 'الاقتراح وصل إلى السواق. الوزن المعتمد ما زال الأصلي (' + r2(totals(o.code).load_kg / 1000) + ' طن) لحد ما يوافق.' };
}

// قرار السواق: قبول → الوزن المقترح، رفض → الأصلي
function driverDecide({ op: opCode, ok, note, user }) {
  ensure();
  const o = opOf(opCode); if (!o) { const e = new Error('النقلة غير موجودة. راجع كود النقلة وابعت تاني.'); e.status = 404; throw e; }
  const t = ensureTicket(opCode); if (!t) { const e = new Error('لا تذكرة ميزان على هذه النقلة.'); e.status = 404; throw e; }
  if (t.scale_dispute_state !== 'pending_driver') { const e = new Error('لا اقتراح ينتظر قرارك. وإن كان لدى العميل تذكرة أخرى فاطلب منه إرسالها أولًا.'); e.status = 409; throw e; }
  const state = ok ? 'accepted' : 'rejected';
  const at = now();
  if (ok) {
    // الوزن المقبول يأخذ صف جزء مستقل حتى يبقى أثر التذكرة الأصلية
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
  try { require('./chat').sys(o.code, ok ? ('السواق قبل الاقتراح. الوزن المعتمد بقى ' + r2(tot.load_kg / 1000) + ' طن. الخطوة القادمة: راجع الفاتورة، ولو فيه فرق في السعر كلّم التشغيل.') : ('السواق رفض الاقتراح. الوزن الأصلي هو المعتمد (' + r2(tot.load_kg / 1000) + ' طن) والخلاف اتسجل للتشغيل. الخطوة القادمة: التشغيل يراجع تذكرة الميزان الرسمية ويقرر.')); } catch (e) {}
  return { ok: true, op: o.code, state, effective_net_kg: tot.load_kg, message: ok ? 'قبلت الوزن المقترح. الوزن المعتمد بقى ' + r2(tot.load_kg / 1000) + ' طن.' : 'رفضت الوزن المقترح. الوزن الأصلي هو المعتمد (' + r2(tot.load_kg / 1000) + ' طن) والخلاف اتسجل للتشغيل.' };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  ensure();
  if (p[0] === 'driver' && p[1] === 'ops' && p[2] && p[3] === 'weigh') {
    const o = opOf(p[2]); if (!o) throw nf('النقلة غير موجودة. راجع كود النقلة من «رحلاتي».');
    const dc = (() => { try { if (u.role === 'driver') return String(u.party || ''); const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : ''; } catch (e) { return ''; } })();
    if (!dc || String(o.driver || '') !== dc) throw forbid('هذه النقلة ليست على حسابك. افتح «رحلاتي» واختر نقلة من القائمة.');
    if (method === 'GET') return send(res, 200, { op: o.code, ticket: ticketOf(o.code), totals: totals(o.code), parts: partsOf(o.code), limit: limitCheck(o.code) }), true;
    const b = (await readBody(req, 8000)) || {};
    if (p[4] === 'weight') {
      // DRV-WEIGHT-PENDING: السواق يكتب وزنه — pending، ومايتحسبش غير بعد تأكيد التشغيل
      try { return send(res, 200, driverWeight({ op: o.code, tons: b.tons, kg: b.kg, user: u })), true; }
      catch (e) { if (e.status === 404) throw nf(e.message); if (e.status === 409 || e.status === 400) return send(res, e.status, { error: e.message, error_en: e.en || require('./errtext').en(e.message) }), true; throw bad(e.message); }
    }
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
    if (!mine) throw forbid('هذه النقلة ليست على حسابك. افتح «رحلاتي» واختر نقلة من القائمة.');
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

module.exports = { ensure, route, addPart, totals, syncTicket, limitCheck, propose, driverDecide, driverWeight, decideDriverWeight, ticketOf, partsOf, SIDES, DRV_STATES, DRV_OPS_ROLES, legalLimit, LIGHT_TYPES, NO_LIMIT_EXEMPT, typeCovered };
