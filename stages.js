'use strict';
// مراحل الرحلة (١٥ مرحلة — قرار محمد 2026-12-14): سجل أحداث فوق حالة النقلة الخمسة.
// الحالة (operations.status) ما بتتغيرش من هنا، غير في المراحل 8 و10 و13 وبنفس مسار السواق القديم.
// الإسناد (٤) دخل بين القبول والتحرك للتحميل، والباقي اتزح ٤→٥ … ١٤→١٥ بترحيل واحد على op_stage_events.
const D = require('./db');
const NAMES = { 1: 'طلب', 2: 'مراجعة الطلب', 3: 'قبول', 4: 'إسناد العربية والسواق', 5: 'تحرك للتحميل', 6: 'في الطريق للتحميل', 7: 'وصول للتحميل', 8: 'تم التحميل', 9: 'عهدة', 10: 'تحرك للتسليم', 11: 'في الطريق', 12: 'وصول للتسليم', 13: 'تم التسليم', 14: 'تحصيل', 15: 'انتهاء' };
const NUM = { CREATE: 1, REVIEW: 2, ACCEPT: 3, ASSIGN: 4, MOVE_LOAD: 5, TO_LOAD: 6, AT_LOAD: 7, LOAD: 8, CUSTODY: 9, MOVE_UNLOAD: 10, TO_UNLOAD: 11, AT_UNLOAD: 12, UNLOAD: 13, COLLECT: 14, END: 15 };
const CLIENT_STAGES = [1, 3, 4, 5, 7, 8, 11, 12, 13, 14];   // الذي يراه العميل (١٠ مراحل) — الباقي داخلي
const DRIVER_LABELS = { 7: 'وصلت إلى موقع التحميل', 8: 'تم التحميل', 9: 'استلمت العهدة', 10: 'بدأت التحرك إلى موقع التسليم', 12: 'وصلت إلى موقع التسليم', 13: 'تم التسليم' };   // أسماء أزرار السائق
// WP-09 (TRIP-09): العهدة (٩) صارت مرحلة في السجل بين التحميل والتحرك — يسجّلها السائق عند استلام العهدة بعد التحميل.
const DRIVER_STAGES = [7, 8, 9, 10, 12, 13];         // ست نقرات للسائق في الرحلة (قرار محمد 66413233 + WP-09)
const PREV = { 4: 3, 5: 4, 6: 5, 7: 3, 8: 7, 9: 8, 10: 8, 11: 10, 12: 10, 13: 12, 14: 13, 15: 14 };   // WP-09: «في الطريق» (١١) علامة داخلية للمكتب — وصول السائق للتسليم (١٢) يتطلب التحرك (١٠) لا ١١ (كان السائق يُقفل فلا يستطيع تسجيل الوصول)
const OFFICE = ['admin', 'executive', 'operations'];
const OFFICE_STAGES = [2, 4, 5, 6, 7, 9, 10, 11, 12, 15];   // الذي يسجّله المكتب (معاينة أو بأثر رجعي بسبب) — WP-09: + العهدة (٩) والانتهاء (١٥) · 2026-12-22: + التحرك للتسليم (١٠) — بوابة العهدة في الشاشة بتبعت ١٠ والسيرفر كان بيرفضها «مرحلة غير صالحة»
const STATUS_OF = { 8: 'تم التحميل', 10: 'في الطريق', 13: 'تم التسليم' };   // المرحلة ← الحالة
const STATUS_STAGE = { 'جاري التنفيذ': 3, 'تم التحميل': 8, 'في الطريق': 10, 'تم التسليم': 13, 'مقفلة مالياً': 15 };   // الحالة ← أقل مرحلة مقابلة (الـfallback) — WP-09 (TRIP-15): «مقفلة مالياً» تظهر «انتهاء» (١٥) لا «تم التسليم» (١٣)
const OFFLINE_MS = 3600e3;
// بند 2685 (قرار محمد 282376684 · ٢٨ ديسمبر ٢٠٢٦): لكل مرحلة قيمتها — القيمة النوعية والرقم بيتسجلوا مع الحدث
D.db.exec(`CREATE TABLE IF NOT EXISTS op_stage_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, stage INTEGER NOT NULL, event_at TEXT NOT NULL, recorded_at TEXT NOT NULL, by_user TEXT, by_role TEXT, reason TEXT, approx INTEGER DEFAULT 0, lat REAL, lng REAL, void INTEGER DEFAULT 0, value_amount REAL, value_cur TEXT, value_kind TEXT, value_source TEXT, qty REAL, weight_kg REAL, cond TEXT, diff_note TEXT);
CREATE INDEX IF NOT EXISTS op_stage_events_op ON op_stage_events(op, stage);`);
// UJ-STAGE-VALUES: أعمدة القيمة بتتضاف لجدول موجود (CREATE TABLE IF NOT EXISTS مش بيضيف أعمدة)
(function valueCols() {
  let have = []; try { have = D.db.prepare("SELECT name FROM pragma_table_info('op_stage_events')").all().map(r => r.name); } catch (e) { return; }
  for (const c of [['value_amount', 'REAL'], ['value_cur', 'TEXT'], ['value_kind', 'TEXT'], ['value_source', 'TEXT'], ['qty', 'REAL'], ['weight_kg', 'REAL'], ['cond', 'TEXT'], ['diff_note', 'TEXT']]) {
    if (have.indexOf(c[0]) < 0) { try { D.db.exec('ALTER TABLE op_stage_events ADD COLUMN ' + c[0] + ' ' + c[1]); } catch (e) {} }
  }
})();
// ترحيل واحد: الإسناد خد رقم ٤ فالباقي اتزح +١ (مرة واحدة، معلّمة في settings)
(function shift() { try {
  if (D.db.prepare("SELECT v FROM settings WHERE k='stages_shift_v2'").get()) return;
  const n = D.db.prepare('UPDATE op_stage_events SET stage=stage+1 WHERE stage>=4').run().changes;
  D.db.prepare("INSERT INTO settings(k,v) VALUES('stages_shift_v2',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(D.now());
  console.log('stages shift v2: ' + n + ' rows');
} catch (e) { console.error('stages shift v2', e.message); } })();
const has = (op, st) => !!D.db.prepare('SELECT 1 FROM op_stage_events WHERE op=? AND stage=? AND void=0').get(op, st);
// بند 494 (١٨ ديسمبر ٢٠٢٦): مفيش انتقال لمرحلة «تم التحميل» من غير سعر عميل محسوب على النقلة.
// الحاجز عند المصدر: السعر (c_rate) بيتسجل قبل التحميل — مش بعد ما العربية تشيل وتتحرك.
function clientPriceOk(opCode) {
  // 2026-12-21 (قرار main): مفيش عمود c_calc مخزّن — السعر بيتحسب في compute.
  // القراءة من صف compute مباشرة (كان الاستعلام بيرمي على العمود الوهمي فالحاجز بيفشل دايمًا).
  let o = null;
  try { const c = require('./compute').computeAll(); o = c && c.maps && c.maps.ops ? c.maps.ops.get(String(opCode || '')) : null; } catch (e) { o = null; }
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  if (!o) { try { o = D.db.prepare('SELECT code, c_rate FROM operations WHERE code=?').get(String(opCode || '')); } catch (e) { return { ok: false, why: 'تعذّر قراءة النقلة: ' + (e && e.message) }; } }
  if (!o) return { ok: false, why: 'النقلة غير موجودة' };
  const price = o.client_price != null && o.client_price !== '' ? +o.client_price : null;
  const v = (o.c_rate == null || o.c_rate === '') ? NaN : +o.c_rate;
  if (Number.isFinite(price) && price > 0) return { ok: true, price };
  if (Number.isFinite(v) && v > 0) return { ok: true, price: v };
  return { ok: false, code: o.code, why: 'النقلة لسه من غير سعر عميل محسوب — سجّل سعر العميل (النولون) قبل «تم التحميل».' };
}
// الفرق بين المستلَم (مرحلة ٨) والمسلَّم (مرحلة ١٣) — كمية/وزن/حالة. ده أساس أي نزاع (قرار 282423439)
function diffVsReceived(op, delivered) {
  const d = delivered || {};
  let rec8 = null;
  try { rec8 = D.db.prepare('SELECT qty, weight_kg, cond FROM op_stage_events WHERE op=? AND stage=8 AND void=0 ORDER BY id DESC LIMIT 1').get(String(op)); } catch (e) { rec8 = null; }
  const out = { received: rec8 ? { qty: rec8.qty == null ? null : +rec8.qty, weight_kg: rec8.weight_kg == null ? null : +rec8.weight_kg, cond: rec8.cond || null } : null,
    delivered: { qty: d.qty == null ? null : +d.qty, weight_kg: d.weight_kg == null ? null : +d.weight_kg, cond: d.cond || null },
    diff: { qty: null, weight_kg: null, cond_changed: false }, labels: [], has_diff: false };
  const r = out.received;
  if (!r) return out;                                   // مفيش استلام مسجّل — مفيش مقارنة
  if (r.qty != null && out.delivered.qty != null) { out.diff.qty = r2v(out.delivered.qty - r.qty); if (out.diff.qty !== 0) { out.labels.push('الكمية ' + r.qty + ' → ' + out.delivered.qty); out.has_diff = true; } }
  if (r.weight_kg != null && out.delivered.weight_kg != null) { out.diff.weight_kg = r2v(out.delivered.weight_kg - r.weight_kg); if (out.diff.weight_kg !== 0) { out.labels.push('الوزن ' + r.weight_kg + ' → ' + out.delivered.weight_kg); out.has_diff = true; } }
  if (r.cond && out.delivered.cond && r.cond !== out.delivered.cond) { out.diff.cond_changed = true; out.labels.push('الحالة ' + r.cond + ' → ' + out.delivered.cond); out.has_diff = true; }
  return out;
}
function rec(op, stage, o) { o = o || {}; const t = D.now(); const at = o.event_at || t;
  if (stage === 8) _lockOnLoad(op, o);
  const sv = stageValue(op, stage, o);
  const _cond = (o.cond == null || o.cond === '') ? null : String(o.cond).trim();
  if (_cond && CONDITIONS.indexOf(_cond) < 0) { const e = new Error('حالة البضاعة «' + _cond + '» مش في القايمة — اختار: ' + CONDITIONS.join(' · ')); e.status = 400; throw e; }
  const _qty = (o.qty == null || o.qty === '') ? null : Number(o.qty);
  const _wt = (o.weight_kg == null || o.weight_kg === '') ? null : Number(o.weight_kg);
  // قرار محمد 282423439: أي فرق بين المستلَم والمسلَّم لازم يتسجّل سببه — مفيش تسليم بفرق صامت
  if (stage === 13) {
    const d = diffVsReceived(op, { qty: _qty, weight_kg: _wt, cond: _cond });
    if (d.has_diff && !String(o.diff_note || '').trim()) {
      const e = new Error('فيه فرق بين المستلَم والمسلَّم (' + d.labels.join(' · ') + ') — سجّل سببه قبل التسليم');
      e.status = 400; e.code = 'POD_DIFF_NEEDS_REASON'; throw e;
    }
  }
  D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx,lat,lng,value_amount,value_cur,value_kind,value_source,qty,weight_kg,cond,diff_note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(op, stage, at, t, o.user || null, o.role || null, o.reason || null, o.approx ? 1 : 0, o.lat ?? null, o.lng ?? null,
      sv ? sv.amount : null, sv ? sv.cur : null, (sv ? sv.kind : (VALUE_KIND[stage] || null)), sv ? sv.source : null,
      Number.isFinite(_qty) ? _qty : null, Number.isFinite(_wt) ? _wt : null, _cond, (o.diff_note || null));
  D.audit(o.user || 'system', 'stage_event', 'operations', op, { stage, name: NAMES[stage], event_at: at, reason: o.reason || undefined, value: sv || undefined }); }
// بند 2685: قيمة كل مرحلة — «استلام البضاعة» تعريفية (declared) · «استلام العهدة» و«تسليم البضاعة» فلوس بتتحرك (cash)
// قرار محمد 282423439 (٢٨ ديسمبر): العهدة cash · تقييم التأمين عند الاستلام declared · المسلَّم quantity (مش فلوس)
const VALUE_KIND = { 8: 'declared', 9: 'cash', 13: 'quantity' };
// حالة البضاعة قايمة مقفولة مش نص حر
const CONDITIONS = ['سليمة', 'تالفة', 'مبللة', 'ناقصة', 'أخرى'];
const VALUE_CODE = { 8: 'goods_received', 9: 'custody', 13: 'goods_delivered' };
const r2v = (n) => Math.round((Number(n) || 0) * 100) / 100;
// المحصَّل الحقيقي دلوقتي على النقلة — نفس مصدر البوابة (paygate.paidFor) مش حساب تاني
function collectedNow(op) {
  try {
    const PG = require('./paygate');
    const comp = require('./compute').computeAll();
    const r = PG.paidFor(comp, String(op));
    if (!r) return null;
    const v = Number(r.collected);
    if (!Number.isFinite(v)) return null;
    const o = comp && comp.maps && comp.maps.ops ? comp.maps.ops.get(String(op)) : null;
    return { amount: r2v(v), cur: (o && (o.k_cur || o.c_cur)) || 'EGP' };
  } catch (e) { return null; }
}
function stageValue(op, stage, o) {
  o = o || {};
  const kind = VALUE_KIND[stage] || null;
  if (o.value_amount != null && o.value_amount !== '' && Number.isFinite(+o.value_amount)) return { amount: r2v(o.value_amount), cur: o.value_cur || 'EGP', kind, source: 'manual' };
  const code = VALUE_CODE[stage];
  if (!code) return null;
  // ١) القيمة الفعلية من البيانات نفسها — الفعلي بيغلب المرجع
  try {
    if (stage === 8) {
      const orow = D.db.prepare('SELECT declared_value, c_cur FROM operations WHERE code=?').get(String(op)) || {};
      const v = Number(orow.declared_value);
      if (Number.isFinite(v) && v > 0) return { amount: r2v(v), cur: orow.c_cur || 'EGP', kind: 'declared', source: 'auto:declared' };
    }
    if (stage === 9) {
      const c = D.db.prepare('SELECT SUM(amount) s FROM custody WHERE operation=? AND COALESCE(void,0)=0').get(String(op)) || {};
      const v = Number(c.s);
      if (Number.isFinite(v) && v > 0) return { amount: r2v(v), cur: 'EGP', kind: 'cash', source: 'auto:custody' };
    }
  } catch (e) {}
  // ٣) وأخيرًا قيمة الخطة — المرجع المبدئي لما مفيش قيمة فعلية على النقلة (قرار main ٢٨ ديسمبر)
  try {
    const orow = D.db.prepare('SELECT offer FROM operations WHERE code=?').get(String(op)) || {};
    const off = orow.offer ? D.db.prepare('SELECT plan_id FROM offers WHERE code=?').get(String(orow.offer)) : null;
    if (off && off.plan_id) {
      const st = D.db.prepare('SELECT value_amount, value_cur FROM transport_plan_stages WHERE plan_id=? AND stage_code=?').get(off.plan_id, code);
      if (st && st.value_amount != null) return { amount: r2v(st.value_amount), cur: st.value_cur || 'EGP', kind, source: 'plan#' + off.plan_id };
    }
  } catch (e) {}
  return null;
}
// 2026-12-20 (main): قفل حق صاحب العربية يتكتب مع حدث التحميل نفسه — إما الاتنين أو مفيش.
// من غيره guardPayout بيرفض كل دفعة مورد على النقلة (server.js:921).
function _lockOnLoad(op, o) { if (!op) return;
  try { require('./ownerlock').lock(op, { username: o.user || 'system' }); } catch (e) { console.error('ownerlock.lock on load ' + op + ': ' + (e && e.message)); throw e; }
  // قاعدة ٥ (قرار محمد): عمولة ديزل بتتحجز الأول من أي تحصيل — الحجز بيفتح مع التحميل بمبلغ العمولة من compute
  try { const c = require('./compute').computeAll(); const x = c && c.maps && c.maps.ops ? c.maps.ops.get(String(op)) : null; if (x) require('./commissionhold').open(op, Number(x.commission_amt) || 0, (x.k_cur || x.c_cur) || 'جنيه', { username: o.user || 'system' }); } catch (e) { console.error('commissionhold.open on load ' + op + ': ' + (e && e.message)); throw e; } }
// مرحلة الإسناد (٤) تُسجَّل أول ما يكون على النقلة مركبة وسائق — لا ضغطة يدوية
function ensureAssigned(code) { try {
  const o = D.db.prepare('SELECT code,driver,truck,assigned_at,assigned_by FROM operations WHERE code=?').get(String(code || '')); if (!o) return false;
  if (!(String(o.driver || '').trim() && String(o.truck || '').trim())) return false;
  if (has(code, NUM.ASSIGN)) return false;
  if (!has(code, NUM.ACCEPT)) rec(code, NUM.ACCEPT, { user: 'system', role: 'system', approx: 1, reason: 'مكمّلة تلقائياً' });
  rec(code, NUM.ASSIGN, { user: o.assigned_by || 'system', role: o.assigned_by ? 'staff' : 'system', event_at: o.assigned_at || undefined, approx: o.assigned_at ? 0 : 1, reason: 'إسناد العربية والسواق' });
  return true;
} catch (e) { return false; } }
// تعبئة تقريبية من audit للنقلات القديمة (وقت التسجيل لا الفعلي، معلّمة approx)
// TEST-FILTER: تعبئة تقريبية للنقلات القديمة من سجل التدقيق — وظيفة تشغيل تعمل على كل الصفوف بقصد
function backfill() { let n = 0; const ops = D.db.prepare('SELECT code, offer, driver, truck, assigned_at FROM operations').all();
  for (const o of ops) { if (D.db.prepare('SELECT 1 FROM op_stage_events WHERE op=? LIMIT 1').get(o.code)) continue;
    const t = {}; const q = D.db.prepare("SELECT at FROM audit WHERE entity='offers' AND action='create' AND code=? ORDER BY id LIMIT 1").get(o.offer || ''); if (q) t[1] = q.at;
    for (const r of D.db.prepare("SELECT at, action, detail FROM audit WHERE entity='operations' AND code=? ORDER BY id").all(o.code)) { let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch {}
      if (r.action === 'create' && !t[3]) t[3] = r.at; const s = (r.action === 'create' || r.action === 'update') ? d.status : null; const m = { 'تم التحميل': 8, 'في الطريق': 10, 'تم التسليم': 13 }[s]; if (m && !t[m]) t[m] = r.at; }
    if (String(o.driver || '').trim() && String(o.truck || '').trim() && !t[4]) t[4] = o.assigned_at || t[3] || D.now();
    for (const k of Object.keys(t)) { D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx) VALUES(?,?,?,?,?,?,?,1)').run(o.code, +k, t[k], D.now(), 'system', 'system', 'تعبئة من سجل التدقيق (تقريبي)'); n++; } }
  return n; }
const view = (op) => {
  const live = collectedNow(op);
  return D.db.prepare('SELECT stage,event_at,recorded_at,by_user,by_role,reason,approx,value_amount,value_cur,value_kind,value_source,qty,weight_kg,cond,diff_note FROM op_stage_events WHERE op=? AND void=0 ORDER BY stage, id').all(op).map(r => Object.assign(r, {
    name: NAMES[r.stage],
    // «المحصَّل وقت التسليم» = value_amount (snapshot تاريخي) · «المحصَّل الحالي» = value_live (حي)
    collected_now_amount: r.stage === 13 && live ? live.amount : null,   // التحصيل بند منفصل عن التسليم (قرار 282423439)
    collected_now_cur: r.stage === 13 && live ? live.cur : null
  }));
};
// المرحلة الحالية: الأبعد بين الأحداث والحالة — لا نقلة تظهر واقفة على «طلب» خطأً
function stageNoOf(o) { let ev = 0; try { const r = D.db.prepare('SELECT MAX(stage) m FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0').get(o.code); ev = r && r.m ? +r.m : 0; } catch (e) {}
  return Math.max(ev, STATUS_STAGE[o.status] || NUM.CREATE); }   // 2026-12-20: مفيش تحويل «مقفلة مالياً» لـ«تم التسليم» — المقفلة = الانتهاء (١٥)
// ---- WP-09: مرحلة الطلب (١) تبتدي من العرض ----------------
// العرض بيتسجل عليه حدث المرحلة ١ وقت إنشائه (مفتاح السجل = كود العرض)، وأول ما تتفتح منه نقلة
// بننقل نفس الحدث (بنفس وقت الطلب) على كود النقلة — فسجل النقلة يبتدي «طلب» بوقت الطلب الحقيقي.
function offerRequest(code, user) { try {
  // TEST-FILTER: قراءة صف عرض واحد بالكود — ليست قائمة ولا عدّاد
  const of_ = D.db.prepare('SELECT code, created_at, date, source FROM offers WHERE code=?').get(String(code || '')); if (!of_) return false;
  if (has(of_.code, NUM.CREATE)) return false;
  const at = of_.created_at || (of_.date ? String(of_.date).slice(0, 10) + 'T00:00:00.000Z' : undefined);
  rec(of_.code, NUM.CREATE, { user: user || 'system', role: user ? 'staff' : 'system', event_at: at, approx: of_.created_at ? 0 : 1, reason: 'طلب العميل' });
  return true; } catch (e) { return false; } }
function tripCreated(opCode) { try {
  // TEST-FILTER: قراءة صف نقلة واحد بالكود — ليست قائمة ولا عدّاد
  const o = D.db.prepare('SELECT code, offer FROM operations WHERE code=?').get(String(opCode || '')); if (!o || !o.offer) return false;
  if (has(o.code, NUM.CREATE)) return false;
  let at = null; try { const r = D.db.prepare('SELECT event_at FROM op_stage_events WHERE op=? AND stage=? AND COALESCE(void,0)=0 ORDER BY id LIMIT 1').get(String(o.offer), NUM.CREATE); at = r && r.event_at; } catch (e) {}
  // TEST-FILTER: قراءة صف عرض واحد بالكود — ليست قائمة ولا عدّاد
  if (!at) { const of_ = D.db.prepare('SELECT created_at, date FROM offers WHERE code=?').get(String(o.offer)); at = (of_ && (of_.created_at || (of_.date ? String(of_.date).slice(0, 10) + 'T00:00:00.000Z' : null))) || undefined; }
  rec(o.code, NUM.CREATE, { user: 'system', role: 'system', event_at: at, approx: at ? 0 : 1, reason: 'طلب العميل (من العرض ' + o.offer + ')' });
  return true; } catch (e) { return false; } }
// WP-09 (TRIP-09): العهدة (٩) بتتسجل مرة واحدة — من دوسة السواق أو من إقراره باستلام العهدة بعد التحميل
function markCustody(opCode, o) { o = o || {}; try {
  const code = String(opCode || ''); if (!code) return false;
  if (has(code, NUM.CUSTODY)) return false;
  if (!has(code, NUM.LOAD)) return false;   // العهدة بعد التحميل
  rec(code, NUM.CUSTODY, { user: o.user || 'system', role: o.role || 'system', event_at: o.event_at || undefined, reason: o.reason || 'استلام العهدة' });
  return true; } catch (e) { return false; } }
// WP-09 (TRIP-15): مرحلة الانتهاء (١٥) تتسجل لما النقلة تتقفل مالياً — مش «تم التسليم» (١٣)
function recordEnd(opCode, o) { o = o || {}; try {
  const code = String(opCode || ''); if (!code) return false;
  if (has(code, NUM.END)) return false;
  if (!has(code, NUM.UNLOAD)) return false;
  if (!has(code, NUM.COLLECT)) rec(code, NUM.COLLECT, { user: 'system', role: 'system', approx: 1, reason: 'مكمّلة تلقائياً' });
  rec(code, NUM.END, { user: o.user || 'system', role: o.role || 'system', event_at: o.event_at || undefined, reason: o.reason || 'إقفال حساب الرحلة' });
  return true; } catch (e) { return false; } }
// UJ-DISP-11-12: نزاع مالي مفتوح على النقلة بيمنع القفل المالي — الشروط في مسار القفل (server.js)
function openFinancialDispute(opCode) { try {
  const code = String(opCode || ''); if (!code) return null;
  return D.db.prepare("SELECT code,type,status,title FROM incidents WHERE operation=? AND type='نزاع مالي' AND COALESCE(status,'') NOT IN ('تم الحل','مغلق بدون حل') ORDER BY id LIMIT 1").get(code) || null;
} catch (e) { return null; } }
// على النقلة عهدة؟ (علم أو مبلغ مخصوم أو سجل عهدة ساري)
function custodyRequired(o) { try {
  if (!o) return false;
  if (String(o.has_custody || '') === 'نعم') return true;
  if (+o.c_custody > 0 || +o.s_custody > 0) return true;   // لو الحقول المحسوبة موجودة على الصف
  return !!D.db.prepare("SELECT 1 FROM custody WHERE 1=1" + D.noTest('custody') + " AND operation=? AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')<>'مرفوض' LIMIT 1").get(String(o.code || '')); } catch (e) { return false; } }
const driverOf = (u) => { if (!u) return null; if (u.role === 'driver') return u.party; if (u.role !== 'portal') return null; const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : null; };
const goodTime = (s, back) => { const t = Date.parse(s); if (!isFinite(t)) return null; const n = Date.now(); if (t > n + 120e3) return null; if (!back && n - t > OFFLINE_MS) return null; return new Date(t).toISOString(); };
// 2026-12-19 (مراجعة أمنية — بند 8): مسار السواق كان بيسجل «تم التسليم» بلا أي إثبات. بوابة الإثبات هنا:
//   POD مرفوع على النقلة أو بوليصة موقّعة (bol_signatures). التحميل والتحرك مش متأثرين.
function deliveryProofOk(op) {
  try { if (require('./payproof').hasPod(String(op))) return { ok: true, via: 'pod' }; } catch (e) {}
  try { const r = D.db.prepare('SELECT COUNT(*) c FROM bol_signatures s JOIN bols b ON b.id=s.bol_id WHERE b.op_code=?').get(String(op)); if (r && +r.c > 0) return { ok: true, via: 'bol_signature' }; } catch (e) {}
  return { ok: false, why: 'تسجيل «تم التسليم» محتاج إثبات تسليم الأول: مستند POD مرفوع على النقلة أو بوليصة موقّعة. ارفع المستند وبعدها سجّل التسليم.' };
}
// 2026-12-19 (مراجعة أمنية — بند 10): حد الوزن كان بيتحسب ويتعرض وبس. لو فيه وزن مسجل فوق السقف (band=block)
//   الحركة بتتقفل — قبل كده النقلة كانت بتتحرك 70 طن على عربية حدها 40.
function weightBlock(op) {
  try { const W = require('./weigh'); const lc = W.limitCheck(String(op)); if (lc && lc.blocked) return { ok: false, why: lc.message || 'الوزن فوق السقف المسموح — قلّل الحمولة أو قسّمها.' }; } catch (e) {}
  return { ok: true };
}

// ---- UJ-DEP-27 (2026-12-22): بوابة «تحرك للتحميل» (5) بتتنفذ على السيرفر ----
// الشروط من movegate.readiness() نفسها — مفيش شرط مكتوب مرتين (الشاشة والسيرفر بيقروا من نفس الدالة).
//   • كل نقلة اتعملت بعد move_gate_since بتتقفل بالشروط.
//   • الأقدم من كده: تحذير في التدقيق وتكمل — الشروط عمرها ما اتطبقت، وتشديدها فجأة
//     كان هيوقف 13 نقلة مفتوحة على برود (كلها بلا موافقة عميل).
//   • الاستثناء: دور مالي + سبب مكتوب ٥ أحرف على الأقل → يعدّي، ويتسجل، ويظهر على كارت النقلة.
const MOVE_GATE_ROLES = ['accountant', 'admin', 'executive'];
function moveGateSince(write) {
  let v = ''; try { v = String((D.getSettings() || {}).move_gate_since || '').slice(0, 10); } catch (e) { v = ''; }
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  if (!write) return null;
  // أول مرة الكود يشتغل والإعداد فاضي: نكتب فيه تاريخ التشغيل الفعلي ونخزّنه — حتمي، ومش معتمد على أي حاجة برّه.
  let today = ''; try { today = require('./dzday').today(); } catch (e) { today = new Date().toISOString().slice(0, 10); }
  try { D.setSetting('move_gate_since', today, 'system'); } catch (e) { }
  try { D.audit('system', 'move_gate_since_set', 'settings', 'move_gate_since', { value: today }); } catch (e) { }
  return today;
}
// نفس تجميع المدخلات اللي GET move-ready بيعمله — دالة واحدة
function moveReadyOf(code, o) {
  const op = o || D.db.prepare('SELECT code, truck, driver, client_ok, status, created_at FROM operations WHERE code=?' + D.noTest('operations')).get(String(code || ''));
  if (!op) return null;
  let acc = null; try { acc = require('./opsaccept').stateOf(op); } catch (e) { acc = null; }
  // PAY-GATE-FAIL-CLOSED (قرار main ٢٢ ديسمبر ٢٠٢٦): الفحص اللي وقع = مش جاهز، مش جاهز.
  // قبل كده كان catch → dep = null، وmovegate.readiness مابيضيفش شرط الديبوزيت خالص لو dep فاضي —
  // فالزر يبان جاهز لما الفحص يقع.
  let dep = null, depFailed = null;
  try { dep = require('./paygate').checkMove(op.code, require('./compute').computeAll()); }
  catch (e) { dep = null; depFailed = (e && e.message) || 'check failed'; }
  let today = null; try { today = require('./dzday').today(); } catch (e) { today = null; }
  const _ready = require('./movegate').readiness({ stage_no: stageNoOf(op), has_truck: !!op.truck, has_driver: !!op.driver, client_ok: op.client_ok, accept_state: acc, deposit: dep, today: today });
  // فحص الديبوزيت اللي وقع بيتحول لشرط مقفول صريح — «مفيش شرط» مش معناها «جاهز»
  if (depFailed) { _ready.can_move = false; _ready.blockers = (_ready.blockers || []).concat([{ key: 'deposit_check', label: 'فحص الديبوزيت وقع — التحرك مقفول', ok: false, why: 'تعذّر فحص العربون: ' + String(depFailed).slice(0, 160) }]); }
  return _ready;
}
// آخر استثناء مسجل على النقلة — بيرجع مع كارت النقلة
function moveGateOverrideOf(code) {
  try {
    const r = D.db.prepare("SELECT at, user, detail FROM audit WHERE entity='operations' AND code=? AND action='move_gate_override' ORDER BY id DESC LIMIT 1").get(String(code || ''));
    if (!r) return null;
    let d = {}; try { d = JSON.parse(r.detail || '{}'); } catch (e) { d = {}; }
    return { at: r.at, by: r.user, reason: d.reason || null, blockers: d.blockers || null };
  } catch (e) { return null; }
}
function moveGate(code, o, u, input) {
  const r = moveReadyOf(code, o);
  if (!r || r.can_move || r.already_moved) return r;
  const since = moveGateSince(true);
  let created = String((o && o.created_at) || '').slice(0, 10);
  if (!created) { try { const x = D.db.prepare('SELECT created_at FROM operations WHERE code=?').get(String(code)); created = String((x && x.created_at) || '').slice(0, 10); } catch (e) { created = ''; } }
  const keys = r.blockers.map((b) => b.key);
  if (created && since && created < since) {   // قديمة: تحذير مش منع
    try { D.audit((u && u.username) || 'system', 'move_gate_warn', 'operations', code, { blockers: keys, since: since, created: created }); } catch (e) { }
    return Object.assign(r, { warned: true, gate_since: since, created: created });
  }
  const why = String((input && (input.move_gate_override || input.override_reason)) || '').trim();
  const role = String((u && u.role) || '');
  if (why.length >= 5 && MOVE_GATE_ROLES.includes(role)) {
    try { D.audit((u && u.username) || 'system', 'move_gate_override', 'operations', code, { reason: why.slice(0, 300), blockers: keys }); } catch (e) { }
    return Object.assign(r, { overridden: true, reason: why, gate_since: since });
  }
  const labels = r.blockers.map((b) => b.label).join(' · ');
  const e = new Error('مش هتتحرك قبل شروط التحرك: ' + labels + (MOVE_GATE_ROLES.includes(role) ? ' — أو اكتب سبب التجاوز (٥ أحرف على الأقل) في (move_gate_override).' : '.')); e.status = 400;
  e.extra = { move_gate: r, code: code };
  throw e;
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  // 2026-12-22 (بند «توقيت مستقل لكل مرحلة + تأكيد العزل»): مسار التوقيت والمهلة (SLA) وعزل العرض
  // حسب الدور مبني في stagetiming.js ومكانش متوصل بأي راوتر — أي GET /op-stages/<code>/timing كان
  // بيقع على معالج القراءة العادي، فيرجّع كل المراحل لكل دور ومن غير ميعاد ولا مهلة.
  if (p[0] === 'op-stages' && p[1] && p[2] === 'timing' && method === 'GET') return require('./stagetiming').route({ res, p, method, u, send, forbid, nf });
  if (p[0] === 'driver' && p[1] === 'stage' && method === 'POST') {
    const dc = driverOf(u); if (!dc) throw forbid('هذه الصفحة لحسابات السائقين فقط');
    const b = await readBody(req, 4000); const st = +b.stage; if (!DRIVER_STAGES.includes(st)) throw bad('مرحلة غير صالحة');
    const odo = (b.odo != null && isFinite(+b.odo) && +b.odo > 0) ? +b.odo : null;
    const o = D.db.prepare("SELECT code,status,client_ok,delivery_date,has_custody FROM operations WHERE driver=?" + D.noTest('operations') + " AND status IN ('جاري التنفيذ','تم التحميل','في الطريق') ORDER BY start_date DESC, rowid DESC LIMIT 1").get(dc); if (!o) throw bad('لا توجد رحلة جارية');
    if (o.client_ok && o.client_ok !== 'موافق') throw bad('الرحلة في انتظار موافقة العميل على الشاحنة.');
    const need = { 7: 'جاري التنفيذ', 8: 'جاري التنفيذ', 10: 'تم التحميل', 12: 'في الطريق', 13: 'في الطريق' }[st];
    if (need && o.status !== need) throw bad('الرحلة تحدّثت من مكان آخر. حدّث الصفحة.');
    if (!has(o.code, NUM.ACCEPT)) rec(o.code, NUM.ACCEPT, { user: 'system', role: 'system', approx: 1, reason: 'مكمّلة تلقائياً' });
    ensureAssigned(o.code);
    if (has(o.code, st)) return send(res, 200, { ok: true, dup: true, stages: view(o.code) }), true;
    if (!has(o.code, PREV[st])) throw bad(`لازم تسجّل «${NAMES[PREV[st]]}» الأول.`);
    // 045(1): بوابة ترتيب المراحل — نفس المصدر لمسار السواق ومسار المكتب (كانت متشالة من الدمج)
    { const _g = require('./stageguard').check(o.code, st, { mode: 'driver' }); if (!_g.ok) { const _e = bad(_g.why); _e.extra = Object.assign({ code: o.code }, _g.extra || {}); throw _e; } }
    // WP-13: التحرك للتسليم (١٠) يمر ببوابة العهدة — خمسة شروط من مصدر واحد مع مسار السائق
    if (st === NUM.MOVE_UNLOAD) { const _g = require('./custodyflow').gate(o.code); if (!_g.ok) { const _e = bad('مش هيتحرك من التحميل قبل شروط بوابة العهدة: ' + _g.blocked.join(' · ')); _e.extra = { custody_gate: _g, code: o.code }; throw _e; } }
    // قرار محمد 2026-12-15: لا تحميل من غير توقيع السائق على إقرار التضامن (البوابة بإعداد bol_driver_joint_sig_gate)
    // 045(1): بوابة ترتيب المراحل لوضع المكتب (كانت متشالة من الدمج)
    { const _g = require('./stageguard').check(o.code, st, { mode: 'office' }); if (!_g.ok) throw bad(_g.why); }
    if (st === 8) { const _j = require('./bol').jointSigOk(o.code); if (!_j.ok) throw bad(_j.why); const _p = clientPriceOk(o.code); if (!_p.ok) throw bad(_p.why); }   // بند 494: حاجز سعر العميل
    if (st === NUM.MOVE_LOAD) { moveGate(o.code, null, u, b); try { require('./paygate').guardMove(o.code, u, b); } catch (e) { if (e && e.code === 'MOVE_PAY_GATE') throw bad(e.message); throw e; } }   // UJ-DEP-26: مفيش تحرك قبل الديبوزيت (بتمنع وبس — صفر خصم)
    if (st === 8) { try { require('./paygate').guard(o.code, u, b); } catch (e) { if (e && e.code === 'PAY_GATE') throw bad(e.message); throw e; } }   // UJ-DEP-26-MOVE-WIRING (٢٥ ديسمبر): بوابة الدفع قبل «تم التحميل» في مسار السواق — كانت مدفونة جوه تعليق بعد دمج، فالمسار كان بيعدّي من غيرها
    if (st === 13) require('./delivergate').guard(o.code, u, b);   // DELIVER-GATE (قرار محمد ٢٢ ديسمبر ٢٠٢٦): البضاعة ماتتسلمش والحساب مفتوح — اتحاد مع cc7c26e
    if (st === 13) { const _dp = deliveryProofOk(o.code); if (!_dp.ok) throw bad(_dp.why); }
    if (st === 10 || st === 13) { const _wb = weightBlock(o.code); if (!_wb.ok) throw bad(_wb.why); }
    const at = goodTime(b.event_at || new Date().toISOString(), false); if (!at) throw bad('وقت الحدث غير صالح أو أقدم من ساعة. حدّث الصفحة.');
    const to = STATUS_OF[st];
    D.tx(() => {
      rec(o.code, st, { user: u.username, role: u.role, event_at: at, lat: isFinite(+b.lat) ? +b.lat : null, lng: isFinite(+b.lng) ? +b.lng : null });
      const patch = {}; if (to) { patch.status = to; if (st === NUM.UNLOAD && !o.delivery_date) patch.delivery_date = require('./dzday').today(); }
      if (st === NUM.AT_LOAD && odo != null) patch.odo_start = odo;
      if (st === NUM.UNLOAD && odo != null) patch.odo_end = odo;
      if (Object.keys(patch).length) D.update('operations', o.code, patch, u.username);
      if (st === NUM.UNLOAD) require('./odo').settle(o.code);
    }); D.bump();
    // UJ-LOAD-30: تنبيه عجز الوزن بعد التسليم — إشعار بس، مفيش أثر مالي
    if (st === NUM.UNLOAD) { try { require('./weightdeficit').check(o.code, u.username); } catch (e) {} }
    if (to) { try { require('./notify').tripStage(o.code, to, u); } catch (e) {} }
    return send(res, 200, { ok: true, status: to || o.status, stages: view(o.code) }), true; }
  // UJ-DEP-27 (2026-12-21): شروط «تحرك للتحميل» — كل الشروط بتظهر (المتحقق والناقص)، والزر يظهر لما تتحقق كلها
  if (p[0] === 'op-stages' && p[1] && p[2] === 'move-ready' && method === 'GET') {
    const code = decodeURIComponent(p[1]);
    const o = D.db.prepare('SELECT code, truck, driver, client_ok, status FROM operations WHERE code=?' + D.noTest('operations')).get(code);
    if (!o) throw nf('الرحلة غير موجودة');
    if (!(u && (OFFICE.includes(u.role) || u.role === 'accountant' || (driverOf(u) && driverOf(u) === o.driver)))) throw forbid('غير مسموح');
    const ready = moveReadyOf(code, o);
    return send(res, 200, Object.assign(ready, { code, override: moveGateOverrideOf(code), gate_since: moveGateSince(false) })), true;
  }
  // UJ-EXP-01-7 (2026-12-22): شروط «تحرك للتسليم» قبل الضغط — نفس فكرة move-ready بس لبوابة العهدة،
  // عشان الموظف يشوف السبب على الشاشة بدل ما يدوس وياخد ٤٠٠.
  if (p[0] === 'op-stages' && p[1] && p[2] === 'unload-ready' && method === 'GET') {
    const code = decodeURIComponent(p[1]);
    const o = D.db.prepare('SELECT code, truck, driver, status, has_custody FROM operations WHERE code=?' + D.noTest('operations')).get(code);
    if (!o) throw nf('الرحلة غير موجودة');
    if (!(u && (OFFICE.includes(u.role) || u.role === 'accountant' || (driverOf(u) && driverOf(u) === o.driver)))) throw forbid('غير مسموح');
    const st = stageNoOf(o);
    const applies = st >= NUM.LOAD && st < NUM.MOVE_UNLOAD;   // من التحميل لحد ما التحرك للتسليم يتسجل
    const cond = []; const add = (key, label, ok, why) => cond.push({ key, label, ok: !!ok, why: ok ? null : (why || null) });
    if (custodyRequired(o)) add('custody_rec', 'العهدة مسجّلة على النقلة (٩)', has(code, NUM.CUSTODY), 'على النقلة عهدة: سجّل «عهدة» (٩) الأول');
    // fail-closed (قرار main): فشل قراءة بوابة العهدة = النقلة مش تتحرك.
    // قبل كده كان catch (e) { g = null; } فالشرط بيختفي من القائمة و can_move يطلع true بالسكوت.
    let g = null;
    try { g = require('./custodyflow').gate(code); }
    catch (e) { add('cust_failed', 'بوابة العهدة', false, 'فحص بوابة العهدة فشل (' + String((e && e.message) || e).slice(0, 120) + ') — مش هنسمح بالتحرك قبل ما تتضح'); }
    if (g && g.required) (g.conditions || []).forEach((c) => add('cust_' + c.key, c.label, c.ok, c.reason));
    const blockers = cond.filter((c) => !c.ok);
    return send(res, 200, { code, stage_no: st, applies, can_move: applies && blockers.length === 0, conditions: cond, blockers }), true;
  }
  if (p[0] === 'op-stages' && p[1] && !p[2] && method === 'GET') { const code = decodeURIComponent(p[1]); const o = D.db.prepare('SELECT code, driver, status FROM operations WHERE code=?' + D.noTest('operations')).get(code); if (!o) throw nf('الرحلة غير موجودة');
    if (!(u && (OFFICE.includes(u.role) || u.role === 'accountant' || (driverOf(u) && driverOf(u) === o.driver)))) throw forbid('غير مسموح');
    return send(res, 200, { code, can_write: OFFICE.includes(u.role), timing: require('./stagetiming').timingsOf(code), names: NAMES, names_i18n: Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, require('./i18n').statePair(v)])), client_stages: CLIENT_STAGES, driver_stages: DRIVER_STAGES, current: stageNoOf(o), stages: view(code) }), true; }
  if (p[0] === 'op-stages' && p[1] === undefined && method === 'POST') {   // الأوبريشن/الأدمن: معاينة (٢) أو تسجيل/تصحيح بأثر رجعي بسبب مكتوب
    if (!(u && OFFICE.includes(u.role))) throw forbid('غير مسموح: لا تملك صلاحية تعديل هذه المرحلة.'); const b = await readBody(req, 4000); const st = +b.stage; if (!OFFICE_STAGES.includes(st)) throw bad('مرحلة غير صالحة');
    const o = D.db.prepare('SELECT code,status,has_custody FROM operations WHERE code=?' + D.noTest('operations')).get(String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
    if (st === NUM.MOVE_UNLOAD && custodyRequired(o) && !has(o.code, NUM.CUSTODY)) throw bad('على الرحلة عهدة: سجّل «عهدة» (٩) الأول وبعدها «تحرك للتسليم».');
    // UJ-DEP-26 (٢١ ديسمبر): بوابة الديبوزيت قبل التحرك — مرحلة ٥ ما تتسجلش في وضع block قبل تحصيل العربون (warn بيسجل بس)
    if (st === NUM.MOVE_LOAD) { moveGate(o.code, null, u, b); require('./paygate').guardMove(o.code, u, b); }
    // UJ-LOAD-GATE-WIRE: بوابة الدفع قبل «تم التحميل» (٨) كانت متوصلة في مسار تعديل النقلة بس
    // (server.js:776) — مسار المراحل كان بيعدي من غيرها. نفس الحارس المشترك، مش نسخة تانية.
    if (st === 8) require('./paygate').guard(o.code, u, b);
    const back = !!b.event_at; const why = String(b.reason || '').trim(); if (back && why.length < 3) throw bad('اكتب سبب التسجيل بأثر رجعي.');
    const at = b.event_at ? goodTime(b.event_at, true) : new Date().toISOString(); if (!at) throw bad('وقت الحدث غير صالح.');
    if (st !== NUM.ASSIGN && st > 2 && !has(o.code, PREV[st])) throw bad(`لازم «${NAMES[PREV[st]]}» تتسجل الأول.`); if (has(o.code, st)) throw bad('هذه المرحلة مسجلة بالفعل.');
    if (st === 8) { const _j = require('./bol').jointSigOk(o.code); if (!_j.ok) throw bad(_j.why); const _p = clientPriceOk(o.code); if (!_p.ok) throw bad(_p.why); }   // بند 494: حاجز سعر العميل — بوابة الدفع على المسار ده متوصلة قبل السطر ده (if st===8) if (st === 8) { try { require('./paygate').guard(o.code, u, b); } catch (e) { if (e && e.code === 'PAY_GATE') throw bad(e.message); throw e; } }   // UJ-LOAD-GATE-WIRE: رجع في الدمج (٢٥ ديسمبر)
    if (st === 13) require('./delivergate').guard(o.code, u, b);   // DELIVER-GATE (قرار محمد ٢٢ ديسمبر ٢٠٢٦): البضاعة ماتتسلمش والحساب مفتوح — اتحاد مع cc7c26e
    if (st === 13) { const _dp = deliveryProofOk(o.code); if (!_dp.ok) throw bad(_dp.why); }
    if (st === 10 || st === 13) { const _wb = weightBlock(o.code); if (!_wb.ok) throw bad(_wb.why); }
    const odo = (b.odo != null && isFinite(+b.odo) && +b.odo > 0) ? +b.odo : null;   // 2026-12-21: العدّاد من شاشة المكتب كمان (٧ بداية · ١٣ نهاية)
    const to = STATUS_OF[st];   // 2026-12-22: ١٠ (تحرك للتسليم) بتحرّك حالة النقلة لـ«في الطريق» زي مسار السواق — من غيرها النقلة تفضل «تم التحميل» والسواق ما يقدرش يسجّل «وصلت للتسليم» (١٢)
    D.tx(() => {
      rec(o.code, st, { user: u.username, role: u.role, event_at: at, reason: why || null });
      if (to) D.update('operations', o.code, { status: to }, u.username);
      if (odo != null && (st === NUM.AT_LOAD || st === NUM.UNLOAD)) {
        D.update('operations', o.code, st === NUM.AT_LOAD ? { odo_start: odo } : { odo_end: odo }, u.username);
        if (st === NUM.UNLOAD) require('./odo').settle(o.code);
      }
    }); D.bump(); if (to) { try { require('./notify').tripStage(o.code, to, u); } catch (e) {} } if (st === 13) { try { require('./weightdeficit').check(o.code, u.username); } catch (e) {} } return send(res, 200, { ok: true, stages: view(o.code), odo: odo }), true; }
  return false; }
// 2026-12-21 (أمر main): أي مرحلة بتغيّر حالة فلوس لازم تسجل حدث في op_stage_events.
// القفل المالي (١٥) والتسليم (١٣) كانوا بيغيّروا الحالة بس، والشاشة بتعرض المرحلة من الحالة (STATUS_STAGE)
// فالسجل كان فاضي — فلوس اتقفلت من غير أثر. الدالة دي بتسجّل الحدث الناقص مرة واحدة بس (idempotent).
function syncMoneyStage(op, o) {
  o = o || {};
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  const r = D.db.prepare('SELECT code, status FROM operations WHERE code=?').get(String(op || ''));
  if (!r) return 0;
  const st = STATUS_STAGE[String(r.status || '')];
  if (!st || st < 13) return 0;
  if (has(r.code, st)) return 0;
  rec(r.code, st, { user: o.user || 'system', role: o.role || 'system', reason: 'حدث مرحلة من تغيير الحالة' });
  return st;
}
// UJ-MONEY-EV-01 (2026-12-22): إعادة فتح نقلة مقفولة ماليًا بتلغي حدث القفل (void=1) مش بتمسحه،
// وبكده has(op,15) بيرجع false والقفل التاني بيتسجل كحدث جديد. من غيره السجل كان بيقول «مقفولة» بعد الفتح.
function voidStage(op, st, o) {
  o = o || {};
  const r = D.db.prepare('SELECT id FROM op_stage_events WHERE op=? AND stage=? AND void=0 ORDER BY id DESC LIMIT 1').get(String(op || ''), +st);
  if (!r) return 0;
  D.db.prepare('UPDATE op_stage_events SET void=1 WHERE id=?').run(r.id);
  D.audit(o.user || 'system', 'stage_event_void', 'operations', String(op || ''), { stage: +st, name: NAMES[+st], reason: String(o.reason || '').slice(0, 300) });
  return 1;
}
// ---- 2026-12-22 (بند «توقيت مستقل لكل مرحلة»): تواريخ الكشوف في الاستيراد ----
// القاعدة: الاستيراد بيكتب صف الحدث من تاريخ الكشف لو العمود موجود وفيه قيمة، وبيسيبه فاضي لو مش موجود.
// مفيش تخمين: مفيش ساعة مخترعة (التاريخ بس، والصف معلّم approx=1 وسببه مكتوب)، ومفيش مرحلة تتسجل من غير تاريخها.
// العمود الوحيد اللي ليه معنى مرحلة واحدة بالظبط في جدول النقلات هو delivery_date → «تم التسليم» (١٣).
const IMPORT_DATE_STAGES = [{ key: 'delivery_date', stage: 13, label: 'تاريخ التسليم' }];
function importDates(opCode, row, user) {
  const code = String(opCode || ''); if (!code || !row) return 0;
  let n = 0;
  for (const m of IMPORT_DATE_STAGES) {
    const raw = String(row[m.key] == null ? '' : row[m.key]).trim(); if (!raw) continue;
    const mm = raw.match(/^(\d{4})-(\d{2})-(\d{2})/); if (!mm) continue;   // تاريخ صحيح بس — أي صيغة تانية تتسيب فاضية
    const day = mm[1] + '-' + mm[2] + '-' + mm[3];
    if (has(code, m.stage)) continue;
    rec(code, m.stage, { user: user || 'system', role: user ? 'staff' : 'system', event_at: day, approx: 1, reason: m.label + ' من الكشف المستورد (تاريخ فقط)' });
    n++;
  }
  return n;
}
module.exports = { route, diffVsReceived, CONDITIONS, VALUE_KIND, importDates, moveGate, moveReadyOf, moveGateOverrideOf, moveGateSince, rec, syncMoneyStage, voidStage, has, view, backfill, ensureAssigned, stageNoOf, offerRequest, tripCreated, markCustody, recordEnd, openFinancialDispute, custodyRequired, clientPriceOk, deliveryProofOk, weightBlock, NAMES, NUM, CLIENT_STAGES, DRIVER_LABELS, DRIVER_STAGES, STATUS_STAGE, STATUS_OF, PREV, OFFICE_STAGES };
try { const n = module.exports.backfill(); if (n) console.log('stages backfill', n); } catch (e) { console.error('stages backfill', e.message); }
