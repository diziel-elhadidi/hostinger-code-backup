'use strict';
// مراحل الرحلة (١٥ مرحلة — قرار محمد 2026-12-14): سجل أحداث فوق حالة النقلة الخمسة.
// الحالة (operations.status) ما بتتغيرش من هنا، غير في المراحل 8 و10 و13 وبنفس مسار السواق القديم.
// الإسناد (٤) دخل بين القبول والتحرك للتحميل، والباقي اتزح ٤→٥ … ١٤→١٥ بترحيل واحد على op_stage_events.
const D = require('./db');
const NAMES = { 1: 'طلب', 2: 'مراجعة الطلب', 3: 'قبول', 4: 'إسناد العربية والسواق', 5: 'تحرك للتحميل', 6: 'في الطريق للتحميل', 7: 'وصول للتحميل', 8: 'تم التحميل', 9: 'عهدة', 10: 'تحرك للتسليم', 11: 'في الطريق', 12: 'وصول للتسليم', 13: 'تم التسليم', 14: 'تحصيل', 15: 'انتهاء' };
const NUM = { CREATE: 1, REVIEW: 2, ACCEPT: 3, ASSIGN: 4, MOVE_LOAD: 5, TO_LOAD: 6, AT_LOAD: 7, LOAD: 8, CUSTODY: 9, MOVE_UNLOAD: 10, TO_UNLOAD: 11, AT_UNLOAD: 12, UNLOAD: 13, COLLECT: 14, END: 15 };
const CLIENT_STAGES = [1, 3, 4, 5, 7, 8, 11, 12, 13, 14];   // اللي العميل بيشوفه (١٠ مراحل) — الباقي داخلي
const DRIVER_LABELS = { 7: 'وصلت إلى موقع التحميل', 8: 'تم التحميل', 9: 'استلمت العهدة', 10: 'بدأت التحرك إلى موقع التسليم', 12: 'وصلت إلى موقع التسليم', 13: 'تم التسليم' };   // أسماء أزرار السواق
// WP-09 (TRIP-09): العهدة (٩) بقت مرحلة في السجل بين التحميل والتحرك — السواق بيسجلها لما يستلم العهدة بعد التحميل.
const DRIVER_STAGES = [7, 8, 9, 10, 12, 13];         // ست دسات للسواق في الرحلة (قرار محمد 66413233 + WP-09)
const PREV = { 4: 3, 5: 4, 6: 5, 7: 3, 8: 7, 9: 8, 10: 8, 11: 10, 12: 10, 13: 12, 14: 13, 15: 14 };   // WP-09: «في الطريق» (١١) علامة داخلية للمكتب — وصول السواق للتسليم (١٢) بيتطلب التحرك (١٠) مش ١١ (كان السواق بيتقفل ومش بيقدر يسجل وصول)   // كل مرحلة بتتطلب اللي قبلها (١٠ بتتطلب ٩ كمان لو على النقلة عهدة)
const OFFICE = ['admin', 'executive', 'operations'];
const OFFICE_STAGES = [2, 4, 5, 6, 7, 9, 11, 12, 15];   // اللي المكتب يسجّله (معاينة أو بأثر رجعي بسبب) — WP-09: + العهدة (٩) والانتهاء (١٥)
const STATUS_OF = { 8: 'تم التحميل', 10: 'في الطريق', 13: 'تم التسليم' };   // المرحلة ← الحالة
const STATUS_STAGE = { 'جاري التنفيذ': 3, 'تم التحميل': 8, 'في الطريق': 10, 'تم التسليم': 13, 'مقفلة مالياً': 15 };   // الحالة ← أقل مرحلة مقابلة (الـfallback) — WP-09 (TRIP-15): المقفلة مالياً بتظهر «انتهاء» (١٥) مش «تم التسليم» (١٣)
const OFFLINE_MS = 3600e3;
D.db.exec(`CREATE TABLE IF NOT EXISTS op_stage_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, stage INTEGER NOT NULL, event_at TEXT NOT NULL, recorded_at TEXT NOT NULL, by_user TEXT, by_role TEXT, reason TEXT, approx INTEGER DEFAULT 0, lat REAL, lng REAL, void INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS op_stage_events_op ON op_stage_events(op, stage);`);
// ترحيل واحد: الإسناد خد رقم ٤ فالباقي اتزح +١ (مرة واحدة، معلّمة في settings)
(function shift() { try {
  if (D.db.prepare("SELECT v FROM settings WHERE k='stages_shift_v2'").get()) return;
  const n = D.db.prepare('UPDATE op_stage_events SET stage=stage+1 WHERE stage>=4').run().changes;
  D.db.prepare("INSERT INTO settings(k,v) VALUES('stages_shift_v2',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(D.now());
  console.log('stages shift v2: ' + n + ' rows');
} catch (e) { console.error('stages shift v2', e.message); } })();
const has = (op, st) => !!D.db.prepare('SELECT 1 FROM op_stage_events WHERE op=? AND stage=? AND void=0').get(op, st);
function rec(op, stage, o) { o = o || {}; const t = D.now(); const at = o.event_at || t;
  D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?)').run(op, stage, at, t, o.user || null, o.role || null, o.reason || null, o.approx ? 1 : 0, o.lat ?? null, o.lng ?? null);
  D.audit(o.user || 'system', 'stage_event', 'operations', op, { stage, name: NAMES[stage], event_at: at, reason: o.reason || undefined }); }
// مرحلة الإسناد (٤) بتتسجل أول ما النقلة يبقى عليها عربية وسواق — مش دوسة يدوية
function ensureAssigned(code) { try {
  const o = D.db.prepare('SELECT code,driver,truck,assigned_at,assigned_by FROM operations WHERE code=?').get(String(code || '')); if (!o) return false;
  if (!(String(o.driver || '').trim() && String(o.truck || '').trim())) return false;
  if (has(code, NUM.ASSIGN)) return false;
  if (!has(code, NUM.ACCEPT)) rec(code, NUM.ACCEPT, { user: 'system', role: 'system', approx: 1, reason: 'مكمّلة تلقائياً' });
  rec(code, NUM.ASSIGN, { user: o.assigned_by || 'system', role: o.assigned_by ? 'staff' : 'system', event_at: o.assigned_at || undefined, approx: o.assigned_at ? 0 : 1, reason: 'إسناد العربية والسواق' });
  return true;
} catch (e) { return false; } }
// تعبئة تقريبية من audit للنقلات القديمة (وقت التسجيل مش الفعلي، معلّمة approx)
// TEST-FILTER: تعبئة تقريبية للنقلات القديمة من سجل التدقيق — وظيفة تشغيل بتشتغل على كل الصفوف بقصد
function backfill() { let n = 0; const ops = D.db.prepare('SELECT code, offer, driver, truck, assigned_at FROM operations').all();
  for (const o of ops) { if (D.db.prepare('SELECT 1 FROM op_stage_events WHERE op=? LIMIT 1').get(o.code)) continue;
    const t = {}; const q = D.db.prepare("SELECT at FROM audit WHERE entity='offers' AND action='create' AND code=? ORDER BY id LIMIT 1").get(o.offer || ''); if (q) t[1] = q.at;
    for (const r of D.db.prepare("SELECT at, action, detail FROM audit WHERE entity='operations' AND code=? ORDER BY id").all(o.code)) { let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch {}
      if (r.action === 'create' && !t[3]) t[3] = r.at; const s = (r.action === 'create' || r.action === 'update') ? d.status : null; const m = { 'تم التحميل': 8, 'في الطريق': 10, 'تم التسليم': 13 }[s]; if (m && !t[m]) t[m] = r.at; }
    if (String(o.driver || '').trim() && String(o.truck || '').trim() && !t[4]) t[4] = o.assigned_at || t[3] || D.now();
    for (const k of Object.keys(t)) { D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx) VALUES(?,?,?,?,?,?,?,1)').run(o.code, +k, t[k], D.now(), 'system', 'system', 'تعبئة من سجل التدقيق (تقريبي)'); n++; } }
  return n; }
const view = (op) => D.db.prepare('SELECT stage,event_at,recorded_at,by_user,by_role,reason,approx FROM op_stage_events WHERE op=? AND void=0 ORDER BY stage, id').all(op).map(r => Object.assign(r, { name: NAMES[r.stage] }));
// المرحلة الحالية: الأبعد بين الأحداث والحالة — مفيش نقلة تظهر واقفة على «طلب» غلط
function stageNoOf(o) { let ev = 0; try { const r = D.db.prepare('SELECT MAX(stage) m FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0').get(o.code); ev = r && r.m ? +r.m : 0; } catch (e) {}
  return Math.max(ev, STATUS_STAGE[o.status] || NUM.CREATE); }   // WP-09 (TRIP-15): مفيش تحويل للحالة قبل الحساب — «مقفلة مالياً» = ١٥ (انتهاء)
// ---- WP-09: مرحلة الطلب (١) تبتدي من العرض ----------------
// العرض بيتسجل عليه حدث المرحلة ١ وقت إنشائه (مفتاح السجل = كود العرض)، وأول ما تتفتح منه نقلة
// بننقل نفس الحدث (بنفس وقت الطلب) على كود النقلة — فسجل النقلة يبتدي «طلب» بوقت الطلب الحقيقي.
function offerRequest(code, user) { try {
  const of_ = D.db.prepare('SELECT code, created_at, date, source FROM offers WHERE code=?').get(String(code || '')); if (!of_) return false;
  if (has(of_.code, NUM.CREATE)) return false;
  const at = of_.created_at || (of_.date ? String(of_.date).slice(0, 10) + 'T00:00:00.000Z' : undefined);
  rec(of_.code, NUM.CREATE, { user: user || 'system', role: user ? 'staff' : 'system', event_at: at, approx: of_.created_at ? 0 : 1, reason: 'طلب العميل' });
  return true; } catch (e) { return false; } }
function tripCreated(opCode) { try {
  const o = D.db.prepare('SELECT code, offer FROM operations WHERE code=?').get(String(opCode || '')); if (!o || !o.offer) return false;
  if (has(o.code, NUM.CREATE)) return false;
  let at = null; try { const r = D.db.prepare('SELECT event_at FROM op_stage_events WHERE op=? AND stage=? AND COALESCE(void,0)=0 ORDER BY id LIMIT 1').get(String(o.offer), NUM.CREATE); at = r && r.event_at; } catch (e) {}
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
// على النقلة عهدة؟ (علم أو مبلغ مخصوم أو سجل عهدة ساري)
function custodyRequired(o) { try {
  if (!o) return false;
  if (String(o.has_custody || '') === 'نعم') return true;
  if (+o.c_custody > 0 || +o.s_custody > 0) return true;   // لو الحقول المحسوبة موجودة على الصف
  return !!D.db.prepare("SELECT 1 FROM custody WHERE 1=1" + D.noTest('custody') + " AND operation=? AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')<>'مرفوض' LIMIT 1").get(String(o.code || '')); } catch (e) { return false; } }
const driverOf = (u) => { if (!u) return null; if (u.role === 'driver') return u.party; if (u.role !== 'portal') return null; const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : null; };
const goodTime = (s, back) => { const t = Date.parse(s); if (!isFinite(t)) return null; const n = Date.now(); if (t > n + 120e3) return null; if (!back && n - t > OFFLINE_MS) return null; return new Date(t).toISOString(); };
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] === 'driver' && p[1] === 'stage' && method === 'POST') {
    const dc = driverOf(u); if (!dc) throw forbid('هذه الصفحة لحسابات السائقين فقط');
    const b = await readBody(req, 4000); const st = +b.stage; if (!DRIVER_STAGES.includes(st)) throw bad('مرحلة غير صالحة');
    const odo = (b.odo != null && isFinite(+b.odo) && +b.odo > 0) ? +b.odo : null;
    const o = D.db.prepare("SELECT code,status,client_ok,delivery_date,has_custody FROM operations WHERE driver=?" + D.noTest('operations') + " AND status IN ('جاري التنفيذ','تم التحميل','في الطريق') ORDER BY start_date DESC, rowid DESC LIMIT 1").get(dc); if (!o) throw bad('لا توجد رحلة جارية');
    if (o.client_ok && o.client_ok !== 'موافق') throw bad('الرحلة في انتظار موافقة العميل على الشاحنة.');
    const need = { 7: 'جاري التنفيذ', 8: 'جاري التنفيذ', 10: 'تم التحميل', 12: 'في الطريق', 13: 'في الطريق' }[st];
    if (need && o.status !== need) throw bad('الرحلة اتحدّثت من مكان تاني. حدّث الصفحة.');
    if (!has(o.code, NUM.ACCEPT)) rec(o.code, NUM.ACCEPT, { user: 'system', role: 'system', approx: 1, reason: 'مكمّلة تلقائياً' });
    ensureAssigned(o.code);
    if (has(o.code, st)) return send(res, 200, { ok: true, dup: true, stages: view(o.code) }), true;
    if (!has(o.code, PREV[st])) throw bad(`لازم تسجّل «${NAMES[PREV[st]]}» الأول.`);
    // WP-09: النقلة اللي عليها عهدة ما تتحركش للتسليم (١٠) قبل ما السواق يسجّل استلام العهدة (٩)
    if (st === NUM.MOVE_UNLOAD && custodyRequired(o) && !has(o.code, NUM.CUSTODY)) throw bad('على الرحلة عهدة: سجّل «عهدة» (استلام العهدة) الأول وبعدها اتحرك للتسليم.');
    // قرار محمد 2026-12-15: مفيش تحميل من غير توقيع السواق على إقرار التضامن (البوابة بإعداد bol_driver_joint_sig_gate)
    if (st === 8) { const _j = require('./bol').jointSigOk(o.code); if (!_j.ok) throw bad(_j.why); }
    const at = goodTime(b.event_at || new Date().toISOString(), false); if (!at) throw bad('وقت الحدث غير صالح أو أقدم من ساعة. حدّث الصفحة.');
    const to = STATUS_OF[st];
    D.tx(() => {
      rec(o.code, st, { user: u.username, role: u.role, event_at: at, lat: isFinite(+b.lat) ? +b.lat : null, lng: isFinite(+b.lng) ? +b.lng : null });
      const patch = {}; if (to) { patch.status = to; if (st === NUM.UNLOAD && !o.delivery_date) patch.delivery_date = new Date().toISOString().slice(0, 10); }
      if (st === NUM.AT_LOAD && odo != null) patch.odo_start = odo;
      if (st === NUM.UNLOAD && odo != null) patch.odo_end = odo;
      if (Object.keys(patch).length) D.update('operations', o.code, patch, u.username);
      if (st === NUM.UNLOAD) require('./odo').settle(o.code);
    }); D.bump();
    if (to) { try { require('./notify').tripStage(o.code, to, u); } catch (e) {} }
    return send(res, 200, { ok: true, status: to || o.status, stages: view(o.code) }), true; }
  if (p[0] === 'op-stages' && p[1] && method === 'GET') { const code = decodeURIComponent(p[1]); const o = D.db.prepare('SELECT code, driver, status FROM operations WHERE code=?' + D.noTest('operations')).get(code); if (!o) throw nf('الرحلة غير موجودة');
    if (!(u && (OFFICE.includes(u.role) || u.role === 'accountant' || (driverOf(u) && driverOf(u) === o.driver)))) throw forbid('غير مسموح');
    return send(res, 200, { code, names: NAMES, names_i18n: Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, require('./i18n').statePair(v)])), client_stages: CLIENT_STAGES, driver_stages: DRIVER_STAGES, current: stageNoOf(o), stages: view(code) }), true; }
  if (p[0] === 'op-stages' && p[1] === undefined && method === 'POST') {   // الأوبريشن/الأدمن: معاينة (٢) أو تسجيل/تصحيح بأثر رجعي بسبب مكتوب
    if (!(u && OFFICE.includes(u.role))) throw forbid('غير مسموح: لا تملك صلاحية تعديل هذه المرحلة.'); const b = await readBody(req, 4000); const st = +b.stage; if (!OFFICE_STAGES.includes(st)) throw bad('مرحلة غير صالحة');
    const o = D.db.prepare('SELECT code,status,has_custody FROM operations WHERE code=?' + D.noTest('operations')).get(String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
    if (st === NUM.MOVE_UNLOAD && custodyRequired(o) && !has(o.code, NUM.CUSTODY)) throw bad('على الرحلة عهدة: سجّل «عهدة» (٩) الأول وبعدها «تحرك للتسليم».');
    const back = !!b.event_at; const why = String(b.reason || '').trim(); if (back && why.length < 3) throw bad('اكتب سبب التسجيل بأثر رجعي.');
    const at = b.event_at ? goodTime(b.event_at, true) : new Date().toISOString(); if (!at) throw bad('وقت الحدث غير صالح.');
    if (st !== NUM.ASSIGN && st > 2 && !has(o.code, PREV[st])) throw bad(`لازم «${NAMES[PREV[st]]}» تتسجل الأول.`); if (has(o.code, st)) throw bad('المرحلة دي متسجلة بالفعل.');
    if (st === 8) { const _j = require('./bol').jointSigOk(o.code); if (!_j.ok) throw bad(_j.why); }
    D.tx(() => rec(o.code, st, { user: u.username, role: u.role, event_at: at, reason: why || null })); D.bump(); return send(res, 200, { ok: true, stages: view(o.code) }), true; }
  return false; }
module.exports = { route, rec, has, view, backfill, ensureAssigned, stageNoOf, offerRequest, tripCreated, markCustody, recordEnd, custodyRequired, NAMES, NUM, CLIENT_STAGES, DRIVER_LABELS, DRIVER_STAGES, STATUS_STAGE, STATUS_OF, PREV, OFFICE_STAGES };
try { const n = module.exports.backfill(); if (n) console.log('stages backfill', n); } catch (e) { console.error('stages backfill', e.message); }
