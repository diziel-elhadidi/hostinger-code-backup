'use strict';
// مراحل الرحلة (١٥ مرحلة — قرار محمد 2026-12-14): سجل أحداث فوق حالة النقلة الخمسة.
// الحالة (operations.status) ما بتتغيرش من هنا، غير في المراحل 8 و10 و13 وبنفس مسار السواق القديم.
// الإسناد (٤) دخل بين القبول والتحرك للتحميل، والباقي اتزح ٤→٥ … ١٤→١٥ بترحيل واحد على op_stage_events.
const D = require('./db');
const NAMES = { 1: 'طلب', 2: 'مراجعة الطلب', 3: 'قبول', 4: 'إسناد العربية والسواق', 5: 'تحرك للتحميل', 6: 'في الطريق للتحميل', 7: 'وصول للتحميل', 8: 'تم التحميل', 9: 'عهدة', 10: 'تحرك للتسليم', 11: 'في الطريق', 12: 'وصول للتسليم', 13: 'تم التسليم', 14: 'تحصيل', 15: 'انتهاء' };
const NUM = { CREATE: 1, REVIEW: 2, ACCEPT: 3, ASSIGN: 4, MOVE_LOAD: 5, TO_LOAD: 6, AT_LOAD: 7, LOAD: 8, CUSTODY: 9, MOVE_UNLOAD: 10, TO_UNLOAD: 11, AT_UNLOAD: 12, UNLOAD: 13, COLLECT: 14, END: 15 };
const CLIENT_STAGES = [1, 3, 4, 5, 7, 8, 11, 12, 13, 14];   // الذي يراه العميل (١٠ مراحل) — الباقي داخلي
// TRIP-06 / TRIP-10 (٢ يناير ٢٠٢٧، قرار محمد): «في الطريق للتحميل» (٦) و«في الطريق» (١١) كانوا في الموديل
//   (NAMES) ومالهمش زرار للسواق — فالسواق يقف عند «وصلت للتحميل» ومفيش تحرك مسجّل، والـflow بيتقطع.
//   الاتنين بقوا أزرار سواق بنفس المسار والجدول (op_stage_events)، بترتيب الموديل نفسه (PREV: ٦ بعد ٥، ١١ بعد ١٠).
const DRIVER_LABELS = { 6: 'في الطريق للتحميل', 7: 'وصلت إلى موقع التحميل', 8: 'تم التحميل', 9: 'استلمت العهدة', 10: 'بدأت التحرك إلى موقع التسليم', 11: 'في الطريق للتسليم', 12: 'وصلت إلى موقع التسليم', 13: 'تم التسليم' };   // أسماء أزرار السائق
// WP-09 (TRIP-09): العهدة (٩) صارت مرحلة في السجل بين التحميل والتحرك — يسجّلها السائق عند استلام العهدة بعد التحميل.
const DRIVER_STAGES = [6, 7, 8, 9, 10, 11, 12, 13];   // TRIP-06/TRIP-10: + «في الطريق للتحميل» (٦) و«في الطريق للتسليم» (١١) — كانوا في الموديل ومالهمش زرار
// DRIVER-FIRST-STAGE-LOCKED-CIRCULAR (٢ يناير ٢٠٢٧، قرار محمد): «في الطريق للتحميل» (٦) و«تحرك للتحميل» (٥)
//   نفس المعنى — و٥ علامة مكتبية مالهاش زرار سواق، فكان السواق يقف على ٦ للأبد (وبعدها ٧ مفتوح قبل ٦ لأن شرطه ٣).
//   الترتيب بقى: قبول (٣) ← في الطريق للتحميل (٦) ← وصول للتحميل (٧). و٥ تفضل علامة توثيق للمكتب.
const PREV = { 4: 3, 5: 4, 6: 3, 7: 6, 8: 7, 9: 8, 10: 8, 11: 10, 12: 10, 13: 12, 14: 13, 15: 14 };   // WP-09: «في الطريق» (١١) علامة داخلية للمكتب — وصول السائق للتسليم (١٢) يتطلب التحرك (١٠) لا ١١ (كان السائق يُقفل فلا يستطيع تسجيل الوصول)
const OFFICE = ['admin', 'executive', 'operations'];
// OFFICE-CAN-RECORD-8-13 (١ يناير ٢٠٢٧، قرار محمد عبر main): المكتب يسجّل «تم التحميل» (٨) و«التسليم» (١٣)
// كمسار بديل لما السواق يتعطّل — بشرط سبب مكتوب ≥٥ حروف، وسطر تدقيق، وعلامة «المكتب» على الحدث.
// بوابة السواق زي ما هي؛ المكتب بديل عند التعطل مش بديل دائم.
const OFFICE_STAGES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
const OFFICE_ALT_STAGES = [8, 13];   // المراحل اللي المكتب بيسجلها بدل السواق — سبب مكتوب إجباري   // STAGE-3-OFFICE-UNWRITABLE + STAGE-14-NO-WRITER (٣٠ ديسمبر): ٣ و١٤ بقوا قابلين للتسجيل من المكتب — بشرط في officeStageGate، مش زرار حر   // الذي يسجّله المكتب (معاينة أو بأثر رجعي بسبب) — WP-09: + العهدة (٩) والانتهاء (١٥) · 2026-12-22: + التحرك للتسليم (١٠) — بوابة العهدة في الشاشة بتبعت ١٠ والسيرفر كان بيرفضها «مرحلة غير صالحة»
const STATUS_OF = { 8: 'تم التحميل', 10: 'في الطريق', 13: 'تم التسليم' };   // المرحلة ← الحالة
const STATUS_STAGE = { 'جاري التنفيذ': 3, 'تم التحميل': 8, 'في الطريق': 10, 'تم التسليم': 13, 'مقفلة مالياً': 15 };   // الحالة ← أقل مرحلة مقابلة (الـfallback) — WP-09 (TRIP-15): «مقفلة مالياً» تظهر «انتهاء» (١٥) لا «تم التسليم» (١٣)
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
// INVOICE-NEEDS-CLOSED-AT / BACKFILL-CLOSED-AT: دالة إقفال واحدة — مسار السواق ومسار المكتب.
function closeIfDelivered(opCode, u) {
  try { return require('./pflow').ensureClosed(opCode, (u && u.username) || 'system', { delivered: true }); }
  catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'stages.closeIfDelivered' }); } catch (x) {} return null; }
}
// DRIVER-STAGE-EVENTS-SILENT-CATCH (٢ يناير ٢٠٢٧): الرمية في مرحلة السواق كانت بتتاكل في `{ }` فاضي —
// لو ensureAssigned أو closeIfDelivered يرمي، المرحلة بتتسجل والنقلة ماتقفلش ومحدش يعرف.
// البوابات زي ما هي (بترمي)، اللي بيتغيّر إن الخطأ بيتسمع ويتسجل. والتسجيل نفسه في try لوحده
// عشان فشل التسجيل مايكسرش تسجيل المرحلة.
function gateErr(op, stage, fnName, err, deps) {
  const d = deps || {};
  const msg = String((err && err.message) || err || '').slice(0, 300);
  const out = { fn: String(fnName || ''), stage: stage == null ? null : stage, message: msg };
  try { (d.audit || D.audit)((d.user) || 'system', 'stage_gate_error', 'operations', String(op || ''), { stage: stage, name: NAMES[stage], fn: out.fn, message: msg }); } catch (x) { }
  try { (d.note || require('./procsafe').note)('swallowed_write', err, { where: 'stages.rec:' + out.fn }); } catch (x) { }
  return out;
}
function rec(op, stage, o) { o = o || {}; const t = D.now(); const at = o.event_at || t;
  if (stage === 8) _lockOnLoad(op, o);
  D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?)').run(op, stage, at, t, o.user || null, o.role || null, o.reason || null, o.approx ? 1 : 0, o.lat ?? null, o.lng ?? null);
  // DEF-093(أ) (٣١ ديسمبر ٢٠٢٦): الإسناد (٤) كان بيتسجل بس وقت ما العربية/السواق يتغيّروا على نقلة موجودة.
  // النقلة اللي بتتولد وعليها عربية وسواق بتستنى قبول (٢) قبل ما الإسناد يتكتب، والقبول بييجي بعدين —
  // ومحدش كان بينادي ensureAssigned تاني، فالمرحلة ٤ تفضل ناقصة للأبد. هنا بنسجّلها لحظة ما القبول يتكتب.
  const gate_errors = [];
  if (stage === NUM.ACCEPT) { try { ensureAssigned(op); } catch (e) { gate_errors.push(gateErr(op, stage, 'ensureAssigned', e, { user: o.user })); } }
  // أي مسار بيسجل «تم التسليم» بيقفل — مفيش POD ⇒ مفيش إقفال
  if (stage === NUM.UNLOAD) { try { closeIfDelivered(op, { username: o.user }); } catch (e) { gate_errors.push(gateErr(op, stage, 'closeIfDelivered', e, { user: o.user })); } }
  D.audit(o.user || 'system', 'stage_event', 'operations', op, { stage, name: NAMES[stage], event_at: at, reason: o.reason || undefined });
  return { ok: gate_errors.length === 0, gate_errors: gate_errors }; }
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
  // TRIP-CREATED-ALREADY-STARTED-OWNER-OK-UNSET (٣٠/١٢/٢٠٢٦): الإنشاء بإسناد كان بيكتب «قبول» مكمّل تلقائياً وبعده «إسناد»،
  //   فالنقلة بتتولد وهي عدّاة مرحلة القبول وموافقة المالك مش بتتسأل أصلًا. مفيش قبول بيتكتب من نفسه: الإسناد بيتسجل
  //   بعد قبول مسجّل بجد، وإلا النقلة بتفضل مستنية القبول.
  if (!has(code, NUM.ACCEPT)) return false;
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
const view = (op) => D.db.prepare('SELECT stage,event_at,recorded_at,by_user,by_role,reason,approx FROM op_stage_events WHERE op=? AND void=0 ORDER BY stage, id').all(op).map(r => Object.assign(r, { name: NAMES[r.stage] }));
// المرحلة الحالية: الأبعد بين الأحداث والحالة — لا نقلة تظهر واقفة على «طلب» خطأً
// TRIP-STAGE-LOG-EMPTY (٣١ ديسمبر ٢٠٢٦): المرحلة كانت بتتقرا من الحالة كمان (Math.max مع STATUS_STAGE)،
// فنقلة «تم التسليم» بلا أي حدث كانت بتظهر مرحلة ١٣ في التايم لاين والـ٢→١٥ «لم تبدأ» — يعني السجل بيكدب.
// القاعدة: **سجل الأحداث هو المصدر**، والحالة مؤشر بس (stageIndicatorOf). مفيش أحداث = مرحلة ١ (الطلب).
function stageNoOf(o) { let ev = 0; try { const r = D.db.prepare('SELECT MAX(stage) m FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0').get(o.code); ev = r && r.m ? +r.m : 0; } catch (e) {}
  return ev > 0 ? ev : NUM.CREATE; }
// مؤشر مش مصدر: أقل مرحلة بتقولها الحالة — للشاشات اللي بتعرض «فين المفروض تكون»، مش لتايم لاين النقلة.
function stageIndicatorOf(o) { let ev = 0; try { const r = D.db.prepare('SELECT MAX(stage) m FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0').get(o.code); ev = r && r.m ? +r.m : 0; } catch (e) {}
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
// DEF-062 (٣١ ديسمبر ٢٠٢٦ — STAGE-NO-BACKFILL): تسجيل مرحلة متقدمة على نقلة قديمة بسبب مكتوب.
// المسار العادي بيرفض التخطي (`لازم «...» تتسجل الأول`) حتى لو فيه سبب — فاللي بيحصل فعلاً (السواق نسي
// يسجّل) ماكانش ليه تصحيح. القواعد: سبب ≥ ١٠ حروف · وقت في الماضي · approx=1 (يعني مش وقت حقيقي مسجّل
// لحظة الحدث) · أثر في action_log · بوابات الفلوس (٨ و١٤) بتفضل شغالة — التخطي مسموح، تجاوز الدفع لأ.
function _bfErr(m) { const e = new Error(m); e.status = 400; return e; }
// DUPLICATE-FUNCTION-DEFINITIONS (٣١ ديسمبر ٢٠٢٦): كان فيه `backfill` تاني بنفس الاسم فوق (تعبئة من audit).
// التعريف التاني ده كان بيغطي الأول (hoisting) — يعني module.exports.backfill بيصدّر المعالج مش التعبئة،
// والنداء اللي تحت في آخر الملف كان بينادي المعالج بلا بيانات. الاسم بقى `backfillStage`.
function backfillStage(o) {
  o = o || {};
  const code = String(o.code || '').trim();
  const st = +o.stage;
  const why = String(o.reason || '').trim();
  if (!code) throw _bfErr('كود الرحلة مطلوب.');
  if (!(st >= 1 && st <= 15)) throw _bfErr('رقم المرحلة لازم يكون من ١ لـ ١٥.');
  if (why.length < 10) throw _bfErr('اكتب سبب التسجيل بأثر رجعي — ١٠ حروف على الأقل.');
  const at = goodTime(o.event_at, true);
  if (!at) throw _bfErr('وقت الحدث لازم يكون تاريخ صحيح في الماضي.');
  const o2 = D.db.prepare('SELECT code,status,has_custody,client_ok FROM operations WHERE code=?' + D.noTest('operations')).get(code);
  if (!o2) throw _bfErr('الرحلة غير موجودة.');
  if (has(code, st)) throw _bfErr('المرحلة ' + st + ' مسجلة بالفعل على الرحلة دي.');
  // بوابات الفلوس مااتلمستش: ٨ (تم التحميل) و١٤ (انتهاء) ليهم شروط مالية — التخطي مسموح، تجاوزها لأ
  if (st === 8) {
    try { require('./paygate').guard(code, { username: o.user || 'backfill', role: o.role || 'admin' }, o); } catch (e) { throw _bfErr('بوابة الدفع: ' + ((e && e.message) || e)); }
    const _j = require('./bol').jointSigOk(code); if (!_j.ok) throw _bfErr(_j.why);
    const _p = clientPriceOk(code); if (!_p.ok) throw _bfErr(_p.why);
  }
  if (st === 14) { const _sg = officeStageGate(st, o2, o, { role: o.role || 'admin' }); if (_sg) throw _bfErr(_sg); }
  rec(code, st, { user: o.user || null, role: o.role || null, event_at: at, reason: why, approx: 1, source: 'backfill' });
  try {
    D.db.prepare(`INSERT INTO action_log(at,username,role,surface,action,entity,entity_id,item_code,before_json,after_json,detail,ok)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(D.now(), o.user || 'system', o.role || null, 'api', 'stage_backfill', 'operations', code, String(st), null,
      JSON.stringify({ stage: st, name: NAMES[st], event_at: at, approx: 1 }), JSON.stringify({ reason: why }), 1);
  } catch (e) { try { D.audit(o.user || 'system', 'stage_backfill', 'operations', code, { stage: st, event_at: at, reason: why }); } catch (e2) { } }
  return { ok: true, code, stage: st, name: NAMES[st], event_at: at, approx: 1, stages: view(code) };
}

function recordEnd(opCode, o) { o = o || {}; try {
  const code = String(opCode || ''); if (!code) return false;
  if (has(code, NUM.END)) return false;
  if (!has(code, NUM.UNLOAD)) return false;
  if (!has(code, NUM.COLLECT)) rec(code, NUM.COLLECT, { user: 'system', role: 'system', approx: 1, reason: 'مكمّلة تلقائياً' });
  rec(code, NUM.END, { user: o.user || 'system', role: o.role || 'system', event_at: o.event_at || undefined, reason: o.reason || 'إقفال حساب الرحلة' });
  return true; } catch (e) { return false; } }
// UJ-DISP-11-12: نزاع مالي مفتوح على النقلة بيمنع القفل المالي — الشروط في مسار القفل (server.js)
const DISPUTE_TYPE = 'نزاع مالي';            // نوع الحادثة (قيمة مخزّنة، مقارنة واحدة في مكان واحد)
const DISPUTE_RESOLVED = 'تم الحل';
const DISPUTE_CLOSED = 'مغلق بدون حل';
function openFinancialDispute(opCode) { try {
  const code = String(opCode || ''); if (!code) return null;
  // GATES-KEYED-ON-FREE-TEXT: النوع والحالات بتتبعت كقيم مش نص جوّه SQL
  return D.db.prepare('SELECT code,type,status,title FROM incidents WHERE operation=? AND type=? AND COALESCE(status,\'\') NOT IN (?,?) ORDER BY id LIMIT 1').get(code, DISPUTE_TYPE, DISPUTE_RESOLVED, DISPUTE_CLOSED) || null;
} catch (e) { return null; } }
// على النقلة عهدة؟ (علم أو مبلغ مخصوم أو سجل عهدة ساري)
function custodyRequired(o) { try {
  if (!o) return false;
  if (require('./statuskeys').isYes(o.has_custody)) return true;   // GATES: نعم/لا بدالة واحدة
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
  // دفاع: أي صف جاي من برّه ناقص أعمدة الموافقات بيتقرا تاني من القاعدة — مفيش بوابة بتقرا undefined.
  const _need = (x) => !x || x.owner_ok === undefined || x.driver_ok === undefined || x.price_mode === undefined;
  const op = (_need(o) ? null : o) || // MOVE-GATE-READS-STALE-APPROVALS (٣٠/١٢/٢٠٢٦): الـSELECT كان بيجيب client_ok بس من غير owner_ok/driver_ok/price_mode،
  //   فـ opsaccept.stateOf كان بيشوفهم undefined ويرجّع «مستنية قبول السواق» حتى بعد ما الاتنين «نعم» في القاعدة.
  // DOCS-GATE-3962: العميل مش عمود على operations — بييجي من العرض (offers.client) عشان بوابة مستندات العميل تشتغل على مسار التحرك.
  D.db.prepare('SELECT o.code, o.truck, o.driver, f.client AS client, o.client_ok, o.owner_ok, o.driver_ok, o.price_mode, o.status, o.created_at FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?' + D.noTest('operations', 'o')).get(String(code || ''));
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
  // DOCS-GATE-WARNING-ONLY (٣٩٦٢): بوابة المستندات كانت على **مسار الإسناد بس** (server.js:1125 ⇒ licgate.assert)،
  //   ومسار «تحرك للتحميل» — اللي هو «أول نقلة» بالنسبة للسواق — مفيهوش أي شرط مستندات.
  //   يعني لافتة شاشة السواق («مش هتقدر تبدأ أول نقلة قبل رفعهم واعتمادهم») كانت كلام مش متنفّذ: السواق يرفع ولا لأ، بيتحرك.
  //   الشرط بقى هنا مع باقي شروط التحرك، وبيحترم مفتاح docsgate.enforce (مقفول = مفيش شرط ومفيش منع، زي باقي بوابات warn).
  //   فشل الفحص = مقفول (نفس قاعدة PAY-GATE-FAIL-CLOSED فوق) — البوابة اللي بتفتح على العطل مش بوابة.
  let _docsEnforce = false;
  try { _docsEnforce = !!require('./docsgate').enforce(); } catch (e) { _docsEnforce = true; }
  if (_docsEnforce) {
    let _docsIssues = null, _docsErr = null;
    try { _docsIssues = require('./licgate').docsIssues(op.truck, op.driver, op.client) || []; } catch (e) { _docsErr = e; }
    const _miss = (_docsIssues || []).map((x) => x.msg);
    const _docsOk = !_docsErr && _miss.length === 0;
    const _docsCond = {
      key: 'docs', label: 'مستندات العربية والسواق والعميل مرفوعة ومعتمدة', ok: _docsOk,
      why: _docsOk ? null : (_docsErr ? 'تعذّر فحص المستندات — التحرك مقفول' : _miss.join(' · ')),
      missing: _docsOk ? [] : _miss
    };
    _ready.conditions = (_ready.conditions || []).concat([_docsCond]);
    if (!_docsOk) { _ready.can_move = false; _ready.blockers = (_ready.blockers || []).concat([_docsCond]); }
  }
  _ready.docs_gate = { enforce: _docsEnforce };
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
    // GATES-KEYED-ON-FREE-TEXT: المراحل المفتوحة من statuses.OPEN_OP_STATUSES كقيم مش نص في SQL
    const _OPEN = require('./statuses').OPEN_OP_STATUSES;
    const o = D.db.prepare('SELECT code,status,client_ok,delivery_date,has_custody FROM operations WHERE driver=?' + D.noTest('operations') + ' AND status IN (?,?,?) ORDER BY start_date DESC, rowid DESC LIMIT 1').get(dc, _OPEN[0], _OPEN[1], _OPEN[2]); if (!o) throw bad('لا توجد رحلة جارية');
    if (o.client_ok && !require('./statuskeys').isApproved(o.client_ok)) throw bad('الرحلة في انتظار موافقة العميل على الشاحنة.');
    const need = { 7: 'جاري التنفيذ', 8: 'جاري التنفيذ', 10: 'تم التحميل', 12: 'في الطريق', 13: 'في الطريق' }[st];
    // STAGE-286-MISLEADING-MESSAGE (٢ يناير ٢٠٢٧): الرسالة كانت «الرحلة تحدّثت من مكان آخر. حدّث الصفحة.»
    //   وده تشخيص غلط: الحالة مش «اتغيّرت في نفس اللحظة» — الحالة (operations.status) مش متزامنة مع
    //   المرحلة اللي بيتسجّلها السواق. الرسالة بقت تقول الحالة الحقيقية والمرحلة اللي محتاجة إيه.
    if (need && o.status !== need) throw bad('المرحلة «' + NAMES[st] + '» بتتسجّل بعد ما تكون حالة النقلة «' + need + '»، وحالتها دلوقتي «' + String(o.status || 'غير محددة') + '». سجّل المرحلة اللي قبلها الأول، أو راجع حالة النقلة مع المكتب.');
    if (!has(o.code, NUM.ACCEPT)) rec(o.code, NUM.ACCEPT, { user: 'system', role: 'system', approx: 1, reason: 'مكمّلة تلقائياً' });
    ensureAssigned(o.code);
    if (has(o.code, st)) return send(res, 200, { ok: true, dup: true, stages: view(o.code) }), true;
    if (!has(o.code, PREV[st])) throw bad(`يجب تسجيل «${NAMES[PREV[st]]}» الأول.`);
    // 045(1): بوابة ترتيب المراحل — نفس المصدر لمسار السواق ومسار المكتب (كانت متشالة من الدمج)
    { const _g = require('./stageguard').check(o.code, st, { mode: 'driver' }); if (!_g.ok) { const _e = bad(_g.why); _e.extra = Object.assign({ code: o.code }, _g.extra || {}); throw _e; } }
    // WP-13: التحرك للتسليم (١٠) يمر ببوابة العهدة — خمسة شروط من مصدر واحد مع مسار السائق
    if (st === NUM.MOVE_UNLOAD) { const _g = require('./custodyflow').gate(o.code); if (!_g.ok) { const _e = bad('مش هيتحرك من التحميل قبل شروط بوابة العهدة: ' + _g.blocked.join(' · ')); _e.extra = { custody_gate: _g, code: o.code }; throw _e; } }
    // قرار محمد 2026-12-15: لا تحميل من غير توقيع السائق على إقرار التضامن (البوابة بإعداد bol_driver_joint_sig_gate)
    // 045(1): بوابة ترتيب المراحل لوضع المكتب (كانت متشالة من الدمج)
    { const _g = require('./stageguard').check(o.code, st, { mode: 'office' }); if (!_g.ok) throw bad(_g.why); }
    if (st === 8) { const _j = require('./bol').jointSigOk(o.code); if (!_j.ok) throw bad(_j.why); const _p = clientPriceOk(o.code); if (!_p.ok) throw bad(_p.why); }   // بند 494: حاجز سعر العميل
    if (st === 8 || st === NUM.MOVE_UNLOAD) { const _ag = require('./tripagree').startGate(o.code); if (!_ag.ok) { const _e = bad(_ag.reason); _e.extra = { agree_gate: _ag, code: o.code }; throw _e; } }   // TRIP-AGREE-GATE
    if (st === NUM.MOVE_LOAD) { moveGate(o.code, null, u, b); try { require('./paygate').guardMove(o.code, u, b); } catch (e) { if (e && e.code === 'MOVE_PAY_GATE') throw bad(e.message); throw e; } }   // UJ-DEP-26: مفيش تحرك قبل الديبوزيت (بتمنع وبس — صفر خصم)
    if (st === 8) { try { require('./paygate').guard(o.code, u, b); } catch (e) { if (e && e.code === 'PAY_GATE') throw bad(e.message); throw e; } }   // UJ-DEP-26-MOVE-WIRING (٢٥ ديسمبر): بوابة الدفع قبل «تم التحميل» في مسار السواق — كانت مدفونة جوه تعليق بعد دمج، فالمسار كان بيعدّي من غيرها
    if (st === 13) require('./delivergate').guard(o.code, u, b);   // DELIVER-GATE (قرار محمد ٢٢ ديسمبر ٢٠٢٦): البضاعة ماتتسلمش والحساب مفتوح — اتحاد مع cc7c26e
    if (st === 13) { const _dp = deliveryProofOk(o.code); if (!_dp.ok) throw bad(_dp.why); }
    if ((st === 13 || st === 15) && !require('./gates').hasCompletePod(o.code)) throw bad(require('./gates').POD_MSG);   // POD-MISSING-TWO-SOURCES
    if (st === 10 || st === 13) { const _wb = weightBlock(o.code); if (!_wb.ok) throw bad(_wb.why); }
    const at = goodTime(b.event_at || new Date().toISOString(), false); if (!at) throw bad('وقت الحدث غير صالح أو أقدم من ساعة. حدّث الصفحة.');
    const to = STATUS_OF[st];
    let _gateErrs = null;
    D.tx(() => {
      _gateErrs = rec(o.code, st, { user: u.username, role: u.role, event_at: at, lat: isFinite(+b.lat) ? +b.lat : null, lng: isFinite(+b.lng) ? +b.lng : null });
      // DRIVER-VERIFY-LOG-DEAD (1 Jan 2027): start-trip trace (selfie+time+coords) was in
      // drvgate.logStart and wired to nothing. Now recorded with MOVE_LOAD (5).
      if (st === NUM.MOVE_LOAD) { try { require('./drvgate').logStart({ code: o.code, driver: driverOf(u) }, { lat: isFinite(+b.lat) ? +b.lat : null, lon: isFinite(+b.lng) ? +b.lng : null, selfieDoc: b.selfie_doc || b.selfie || null, byUser: u.username }); } catch (e) { try { D.audit(u.username, 'driver_start_log_failed', 'operations', o.code, { error: String((e && e.message) || e) }); } catch (e2) {} } }
      const patch = {}; if (to) { patch.status = to; if (st === NUM.UNLOAD && !o.delivery_date) patch.delivery_date = require('./dzday').today(); }
      // INVOICE-NEEDS-CLOSED-AT (٢ يناير ٢٠٢٧، قرار main): «تم التسليم» كان بيسجل الحالة وبس، وclosed_at
      //   يفضل فاضي — والفاتورة بتشترط closed_at ⇒ مفيش فاتورة على أي نقلة. الإقفال = إثبات تسليم
      //   (pflow.close، والمستند لازم يكون على النقلة دي — pflow.js:82-90). النقلة اللي بلا POD
      //   **تفضل مفتوحة** (قاعدة محمد: مفيش مهمة تتقفل من غير إثبات مرفق) — مفيش أي تخفيف للشرط.
      if (st === NUM.UNLOAD) {
        try {
          const _PF = require('./pflow');
          const _stt = _PF.state(o.code);
          if (!_stt.closed_at) {
            const _doc = D.db.prepare("SELECT id FROM attachments WHERE entity='operations' AND ref_code=? AND (kind LIKE '%pod%' OR kind LIKE '%POD%' OR kind LIKE '%تسليم%') ORDER BY id DESC LIMIT 1").get(String(o.code));
            if (_doc) _PF.close({ code: o.code }, 'operations', u.username, _doc.id, null);
          }
        } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'stages.js:invoice-needs-closed-at' }); }
      }
      if (st === NUM.AT_LOAD && odo != null) patch.odo_start = odo;
      if (st === NUM.UNLOAD && odo != null) patch.odo_end = odo;
      if (Object.keys(patch).length) D.update('operations', o.code, patch, u.username);
      if (st === NUM.UNLOAD) require('./odo').settle(o.code);
    }); D.bump();
    // UJ-LOAD-30: تنبيه عجز الوزن بعد التسليم — إشعار بس، مفيش أثر مالي
    if (st === NUM.UNLOAD) { try { require('./weightdeficit').check(o.code, u.username); } catch (e) {} }
    if (to) { try { require('./notify').tripStage(o.code, to, u); } catch (e) {} }
    return send(res, 200, { ok: true, status: to || o.status, stages: view(o.code), gate_errors: (_gateErrs && _gateErrs.gate_errors) || [] }), true; }
  // UJ-DEP-27 (2026-12-21): شروط «تحرك للتحميل» — كل الشروط بتظهر (المتحقق والناقص)، والزر يظهر لما تتحقق كلها
  if (p[0] === 'op-stages' && p[1] && p[2] === 'move-ready' && method === 'GET') {
    const code = decodeURIComponent(p[1]);
    // MOVE-GATE-READS-STALE-APPROVALS (٣٠/١٢/٢٠٢٦): الراوت كان بيبعت صف ناقص لـmoveReadyOf فالبوابة تقرا undefined ⇒ «مستنية قبول السواق» دايمًا.
    const o = D.db.prepare('SELECT o.code, o.truck, o.driver, f.client AS client, o.client_ok, o.owner_ok, o.driver_ok, o.price_mode, o.status FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?' + D.noTest('operations', 'o')).get(code);
    if (!o) throw nf('الرحلة غير موجودة');
    if (!(u && (OFFICE.includes(u.role) || u.role === 'accountant' || (driverOf(u) && driverOf(u) === o.driver)))) throw forbid('غير مسموح');
    const ready = moveReadyOf(code, o);
    return send(res, 200, Object.assign(ready, { code, override: moveGateOverrideOf(code), gate_since: moveGateSince(false) })), true;
  }
  // UJ-EXP-01-7 (2026-12-22): شروط «تحرك للتسليم» قبل الضغط — نفس فكرة move-ready بس لبوابة العهدة،
  // عشان الموظف يشوف السبب على الشاشة بدل ما يدوس وياخد ٤٠٠.
  // STAGE-GATE-REASON-VISIBLE: قراءة شروط مرحلة قبل الضغط — نفس شكل /unload-ready، وبتوصف مش بتقرر.
  if (p[0] === 'op-stages' && p[1] && p[2] === 'gate' && method === 'GET') {
    const code = decodeURIComponent(p[1]); const st = +((req && req.url && /[?&]stage=(\d+)/.exec(String(req.url)) || [])[1] || 0);
    if (!(st > 0)) throw bad('حدد رقم المرحلة (?stage=N).');
    if (!(u && (OFFICE.includes(u.role) || u.role === 'accountant' || (driverOf(u) && driverOf(u) === null) || driverOf(u)))) throw forbid('غير مسموح');
    return send(res, 200, gateOf(code, st, u)), true;
  }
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
  // DEF-062: التسجيل بأثر رجعي — راوت مستقل عشان مايفتحش التخطي على المسار العادي
  if (p[0] === 'op-stages' && p[1] === 'backfill' && method === 'POST') {
    if (!(u && ['admin', 'executive'].includes(u.role))) throw forbid('التسجيل بأثر رجعي للإدارة (admin/executive) — مسار التشغيل العادي مايفتحش التخطي.');
    const b = (await readBody(req, 4000)) || {};
    try { return send(res, 200, backfillStage(Object.assign({}, b, { user: u.username, role: u.role }))), true; }
    catch (e) { throw bad(e && e.message); }
  }
  if (p[0] === 'op-stages' && p[1] === undefined && method === 'POST') {   // الأوبريشن/الأدمن: معاينة (٢) أو تسجيل/تصحيح بأثر رجعي بسبب مكتوب
    if (!(u && OFFICE.includes(u.role))) throw forbid('غير مسموح: لا تملك صلاحية تعديل هذه المرحلة.'); const b = await readBody(req, 4000); const st = +b.stage; if (!OFFICE_STAGES.includes(st)) throw bad('مرحلة غير صالحة');
    const o = D.db.prepare('SELECT code,status,has_custody,client_ok FROM operations WHERE code=?' + D.noTest('operations')).get(String(b.code || '')); if (!o) throw nf('الرحلة غير موجودة');
    { const _sg = officeStageGate(st, o, b, u); if (_sg) throw bad(_sg); }   // شرط المرحلتين ٣ و١٤ — مفيش تخطي ومفيش تسجيل صامت
    if (st === NUM.MOVE_UNLOAD && custodyRequired(o) && !has(o.code, NUM.CUSTODY)) throw bad('على الرحلة عهدة: سجّل «عهدة» (٩) الأول وبعدها «تحرك للتسليم».');
    // UJ-DEP-26 (٢١ ديسمبر): بوابة الديبوزيت قبل التحرك — مرحلة ٥ ما تتسجلش في وضع block قبل تحصيل العربون (warn بيسجل بس)
    if (st === NUM.MOVE_LOAD) { moveGate(o.code, null, u, b); require('./paygate').guardMove(o.code, u, b); }
    // UJ-LOAD-GATE-WIRE: بوابة الدفع قبل «تم التحميل» (٨) كانت متوصلة في مسار تعديل النقلة بس
    // (server.js:776) — مسار المراحل كان بيعدي من غيرها. نفس الحارس المشترك، مش نسخة تانية.
    if (st === 8) require('./paygate').guard(o.code, u, b);
    const back = !!b.event_at; const why = String(b.reason || '').trim(); if (back && why.length < 3) throw bad('اكتب سبب التسجيل بأثر رجعي.');
    // OFFICE-CAN-RECORD-8-13: المرحلتين دول أصلهما مسار السواق — تسجيلهم من المكتب لازم يبقى مبرَّر ومكتوب.
    if (OFFICE_ALT_STAGES.includes(st) && why.length < 5) throw bad('تسجيل «' + NAMES[st] + '» من المكتب بدل السواق لازم سبب مكتوب (٥ حروف على الأقل) — السبب بيتسجل في التدقيق مع اسمك.');
    const at = b.event_at ? goodTime(b.event_at, true) : new Date().toISOString(); if (!at) throw bad('وقت الحدث غير صالح.');
    // STAGE-NO-BACKFILL (٣١ ديسمبر ٢٠٢٦، أمر main): نقلة قديمة اتبنت قبل سجل المراحل، فمرحلتها السابقة
    // مش موجودة — والرفض «لازم X تتسجل الأول» كان بيمنع أي تسجيل عليها للأبد. التسجيل بأثر رجعي بقى
    // متاح من نفس الراوت بشرطين: طلب صريح (backfill=true) وسبب مكتوب (١٠ حروف) — ويتسجل approx=1
    // وsource='backfill' في السجل + action_log. بوابات الفلوس (٨ و١٤) زي ما هي ومابتتجاوزش.
    let _bf = false;
    if (st !== NUM.ASSIGN && st > 2 && PREV[st] && !has(o.code, PREV[st])) {
      if (b.backfill === true && why.length >= 10) _bf = true;
      else throw bad(`لازم «${NAMES[PREV[st]]}» تتسجل الأول. لو دي نقلة قديمة من غير سجل مراحل: ابعت backfill=true مع سبب مكتوب (١٠ حروف على الأقل) — التسجيل هيتحفظ بأثر رجعي.`);
    }
    if (has(o.code, st)) throw bad('هذه المرحلة مسجلة بالفعل.');
    if (st === 8) { const _j = require('./bol').jointSigOk(o.code); if (!_j.ok) throw bad(_j.why); const _p = clientPriceOk(o.code); if (!_p.ok) throw bad(_p.why); }   // بند 494: حاجز سعر العميل — بوابة الدفع على المسار ده متوصلة قبل السطر ده (if st===8) if (st === 8) { try { require('./paygate').guard(o.code, u, b); } catch (e) { if (e && e.code === 'PAY_GATE') throw bad(e.message); throw e; } }   // UJ-LOAD-GATE-WIRE: رجع في الدمج (٢٥ ديسمبر)
    if (st === 8) { const _ag = require('./tripagree').startGate(o.code); if (!_ag.ok) { const _e = bad(_ag.reason); _e.extra = { agree_gate: _ag, code: o.code }; throw _e; } }   // TRIP-AGREE-GATE (مسار المكتب)
    if (st === 13) require('./delivergate').guard(o.code, u, b);   // DELIVER-GATE (قرار محمد ٢٢ ديسمبر ٢٠٢٦): البضاعة ماتتسلمش والحساب مفتوح — اتحاد مع cc7c26e
    if (st === 13) { const _dp = deliveryProofOk(o.code); if (!_dp.ok) throw bad(_dp.why); }
    if ((st === 13 || st === 15) && !require('./gates').hasCompletePod(o.code)) throw bad(require('./gates').POD_MSG);   // POD-MISSING-TWO-SOURCES
    if (st === 10 || st === 13) { const _wb = weightBlock(o.code); if (!_wb.ok) throw bad(_wb.why); }
    const odo = (b.odo != null && isFinite(+b.odo) && +b.odo > 0) ? +b.odo : null;   // 2026-12-21: العدّاد من شاشة المكتب كمان (٧ بداية · ١٣ نهاية)
    const to = STATUS_OF[st];   // 2026-12-22: ١٠ (تحرك للتسليم) بتحرّك حالة النقلة لـ«في الطريق» زي مسار السواق — من غيرها النقلة تفضل «تم التحميل» والسواق ما يقدرش يسجّل «وصلت للتسليم» (١٢)
    D.tx(() => {
      // OFFICE-CAN-RECORD-8-13: الحدث بيتسجل بعلامة «المكتب» بدل دور المستخدم — أي حد يشوف السجل
      // يعرف إن المرحلة اتسجلت من المكتب مش من السواق (الدور الحقيقي في سطر التدقيق تحت).
      const _altRole = OFFICE_ALT_STAGES.includes(st) ? 'المكتب' : u.role;
      rec(o.code, st, { user: u.username, role: _altRole, event_at: at, reason: why || null, approx: _bf ? 1 : 0, source: _bf ? 'backfill' : undefined });
      if (to) D.update('operations', o.code, { status: to }, u.username);
      if (odo != null && (st === NUM.AT_LOAD || st === NUM.UNLOAD)) {
        D.update('operations', o.code, st === NUM.AT_LOAD ? { odo_start: odo } : { odo_end: odo }, u.username);
        if (st === NUM.UNLOAD) require('./odo').settle(o.code);
      }
    }); D.bump();
    // OFFICE-CAN-RECORD-8-13: سطر تدقيق لكل تسجيل من المكتب لمرحلة أصلها للسواق — مين · إمتى · السبب · المرحلة · النقلة.
    if (OFFICE_ALT_STAGES.includes(st)) { try { D.audit(u.username, 'stage_recorded_by_office', 'operations', o.code, { stage: st, name: NAMES[st], reason: why, role: u.role, at: at }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'stages.js:office-alt-audit' }); } catch (e2) { } } }
    if (_bf) { try { D.db.prepare(`INSERT INTO action_log(at,username,role,surface,action,entity,entity_id,item_code,before_json,after_json,detail,ok)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(D.now(), u.username, u.role || null, 'api', 'stage_backfill', 'operations', o.code, String(st), null,
        JSON.stringify({ stage: st, name: NAMES[st], event_at: at, approx: 1 }), JSON.stringify({ reason: why }), 1); } catch (e) { try { D.audit(u.username, 'stage_backfill', 'operations', o.code, { stage: st, event_at: at, reason: why }); } catch (e2) {} } }
    if (to) { try { require('./notify').tripStage(o.code, to, u); } catch (e) {} } if (st === 13) { try { require('./weightdeficit').check(o.code, u.username); } catch (e) {} } return send(res, 200, { ok: true, stages: view(o.code), odo: odo }), true; }
  return false; }
// 2026-12-21 (أمر main): أي مرحلة بتغيّر حالة فلوس لازم تسجل حدث في op_stage_events.
// القفل المالي (١٥) والتسليم (١٣) كانوا بيغيّروا الحالة بس، والشاشة بتعرض المرحلة من الحالة (STATUS_STAGE)
// فالسجل كان فاضي — فلوس اتقفلت من غير أثر. الدالة دي بتسجّل الحدث الناقص مرة واحدة بس (idempotent).
// STAGE-3-14-OFFICE (٣٠ ديسمبر ٢٠٢٦، أمر محمد عبر main): ٣ و١٤ بقوا قابلين للتسجيل من المكتب،
// بس بشروط حقيقية — مش زرار حر، ومفيش تخطي: بوابة PREV تحت المكان ده وبتفضل زي ما هي.
// STAGE-GATE-REASON-VISIBLE (١ يناير ٢٠٢٧ — أمر محمد عبر main): وصف شروط تسجيل مرحلة **قبل** الضغط.
//   القاعدة: الدالة دي **بتوصف** مش بتقرر — بتنادي نفس الدوال اللي مسار التسجيل (POST) بينادي عليها،
//   فأي شرط جديد في أي واحدة منهم بيظهر هنا لوحده من غير ما نعدّل حاجة. مفيش قاعدة جديدة هنا.
//   بيرجّع { can_move, conditions:[{key,label,ok,why}], blockers:[...] } — نفس شكل /unload-ready.
function gateOf(code, st, u) {
  const o = D.db.prepare('SELECT code,status,has_custody,client_ok FROM operations WHERE code=?' + D.noTest('operations')).get(String(code || ''));
  if (!o) { const e = new Error('الرحلة غير موجودة'); e.status = 404; throw e; }
  const cond = [];
  const add = (key, label, ok, why) => { cond.push({ key, label, ok: !!ok, why: ok ? null : (why || null) }); return !!ok; };
  // بندير دالة بوابة: أي throw = ممنوع برسالتها، أي رجوع {ok:false} = ممنوع بـwhy، أي حاجة تانية = مسموح
  const run = (key, label, fn) => {
    try {
      const r = fn();
      // GATE-WHY-IS-A-SENTENCE (١ يناير ٢٠٢٧): paygate بيرجّع {ok:false, why:'CREDIT_LIMIT', message:'…جملة عربية…'}.
      //   الشاشة كانت بتعرض الكود (CREDIT_LIMIT) بدل الجملة. القاعدة: **الجملة أولًا**، والكود آخر حل.
      if (r && typeof r === 'object' && 'ok' in r) {
        const _m = [r.message, r.msg, r.reason, r.why].find((x) => typeof x === 'string' && /[\u0600-\u06FF]/.test(x));
        return add(key, label, r.ok, _m || r.why || r.reason || null);
      }
      if (r === false) return add(key, label, false, null);
      return add(key, label, true);
    } catch (e) { return add(key, label, false, String((e && e.message) || e).slice(0, 240)); }
  };
  if (has(o.code, st)) add('already', 'المرحلة مش مسجّلة قبل كده', false, 'هذه المرحلة مسجلة بالفعل.');
  else {
    if (st !== NUM.ASSIGN && st > 2 && PREV[st] && !has(o.code, PREV[st])) add('prev', 'المرحلة السابقة مسجّلة', false, `يجب «${NAMES[PREV[st]]}» تتسجل الأول.`);
    else add('prev', 'المرحلة السابقة مسجّلة', true);
    if (st === NUM.ACCEPT || st === NUM.COLLECT) run('office', 'شرط المرحلة', () => { const m = officeStageGate(st, o, {}, u); if (m) throw new Error(m); return true; });
    if (st === NUM.MOVE_LOAD) { run('movegate', 'بوابة التحرك للتحميل', () => moveGate(o.code, null, u, {})); run('paymove', 'العربون قبل التحرك', () => require('./paygate').guardMove(o.code, u, {})); }
    if (st === NUM.LOAD) { run('pay', 'الدفع قبل التحميل', () => require('./paygate').guard(o.code, u, {})); run('joint', 'توقيع البوليصة المشترك', () => require('./bol').jointSigOk(o.code)); run('cprice', 'سعر العميل', () => clientPriceOk(o.code)); run('agree', 'اتفاق النقلة', () => require('./tripagree').startGate(o.code)); }
    if (st === NUM.MOVE_UNLOAD) { run('custody', 'العهدة مسجّلة', () => { if (custodyRequired(o) && !has(o.code, NUM.CUSTODY)) throw new Error('على الرحلة عهدة: سجّل «عهدة» (٩) الأول وبعدها «تحرك للتسليم».'); return true; }); }
    if (st === NUM.MOVE_UNLOAD || st === NUM.UNLOAD) run('weight', 'وزن النقلة', () => weightBlock(o.code));
    if (st === NUM.UNLOAD) { run('deliver', 'بوابة التسليم', () => require('./delivergate').guard(o.code, u, {})); run('proof', 'إثبات التسليم', () => deliveryProofOk(o.code)); }
    if (st === NUM.UNLOAD || st === NUM.END) run('pod', 'صورة التسليم (POD)', () => ({ ok: require('./gates').hasCompletePod(o.code), why: require('./gates').POD_MSG }));
  }
  const blockers = cond.filter((c) => !c.ok);
  return { code: o.code, stage: st, stage_name: NAMES[st] || null, can_move: blockers.length === 0, conditions: cond, blockers };
}

function officeStageGate(st, o, b, u) {
  b = b || {};
  const reason = String(b.reason || '').trim();
  if (st === NUM.ACCEPT) {
    let okClient = false;
    try { okClient = !!(o && o.client_ok && require('./statuskeys').isApproved(o.client_ok)); } catch (e) { okClient = false; }
    if (!okClient && reason.length < 5) return 'المرحلة ٣ (قبول) تحتاج موافقة العميل على العربية، أو سبب مكتوب (٥ حروف على الأقل) يتسجل في التدقيق.';
  }
  if (st === NUM.COLLECT) {
    let paid = false;
    try { const rows = require('./payplan').planFor(o.code) || []; paid = rows.some((r) => String(r && r.status || '') === 'مدفوعة'); } catch (e) { paid = false; }
    const waiver = reason.length >= 5 && !!(u && ['admin', 'executive'].includes(String(u.role || '')));
    if (!paid && !waiver) return 'المرحلة ١٤ (تحصيل) تحتاج دفعة مسجّلة على خطة السداد، أو إعفاء بسبب مكتوب من الإدارة.';
  }
  return null;
}

// TRIP-STAGE-LOG-EMPTY (٣٠ ديسمبر ٢٠٢٦): أي تغيير حالة حقيقي على النقلة لازم يكتب حدث مرحلة حقيقي.
// الجذر: server.js كان بينادي syncMoneyStage اللي بيسجّل ١٣+ بس، فالحالات ٣/٨/١٠ كانت بتتغير بلا حدث.
function syncFromStatus(op, o) {
  o = o || {};
  const r = D.db.prepare('SELECT code, status FROM operations WHERE code=?').get(String(op || ''));
  if (!r) return 0;
  const st = STATUS_STAGE[String(r.status || '')];
  if (!st) return 0;
  if (has(r.code, st)) return 0;
  // بنسجل الانتقال الحقيقي بس — مفيش كتابة لتاريخ مش معروف (مفيش approx هنا).
  try {
    rec(r.code, st, { user: o.user || 'system', role: o.role || 'system', reason: o.reason || ('حدث مرحلة من تغيير الحالة إلى «' + String(r.status || '') + '»'), source: o.source || 'status' });
  } catch (e) {
    // بوابة (زي موافقة العميل على العربية قبل التحميل) منعت الحدث: مانسجّلوش ومابنكسروش الطلب —
    // بنسجّل الرفض في التدقيق عشان يبان، والمرحلة هتتسجل من مسارها الحقيقي لما البوابة تتحقق.
    try { D.audit(o.user || 'system', 'stage_event_blocked', 'operations', r.code, { stage: st, status: String(r.status || ''), error: String((e && e.message) || e).slice(0, 200) }); } catch (e2) {}
    return 0;
  }
  return st;
}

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
module.exports = { gateOf,  officeStageGate, syncFromStatus, route, importDates, moveGate, moveReadyOf, moveGateOverrideOf, moveGateSince, rec, syncMoneyStage, voidStage, has, view, backfill, stageBackfill: backfill, ensureAssigned, stageNoOf, stageIndicatorOf, offerRequest, tripCreated, markCustody, recordEnd, openFinancialDispute, custodyRequired, clientPriceOk, deliveryProofOk, weightBlock, NAMES, NUM, PREV, OFFICE_STAGES, CLIENT_STAGES, DRIVER_LABELS, DRIVER_STAGES, STATUS_STAGE, STATUS_OF, PREV, OFFICE_STAGES };
try { const n = module.exports.backfill(); if (n) console.log('stages backfill', n); } catch (e) { console.error('stages backfill', e.message); }
