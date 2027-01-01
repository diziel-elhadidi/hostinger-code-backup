'use strict';
/* driver-stage-events.js — سيرفر «العطلة»
 *
 * بيدّي كل حدث من الموبايل مساحة تخزين واحدة، ويضمن إن إعادة المحاولة
 * (سواق قعد في مكان مفيهوش شبكة ودوس ٥ مرات) متعملش ٥ صفوف.
 *
 * بيتوصّل في server.js كده:
 *     const dse = require('./driver-stage-events');
 *     dse.ensureSchema(db);
 *     // جوه الراوتر، في فرع driver:
 *     if (path === 'driver/stage-event' && method === 'POST') {
 *       const out = dse.handleStageEvent(db, body, { actor: req.user && req.user.username });
 *       return send(res, out.status, out.json);
 *     }
 *     if (path === 'driver/stage-times' && method === 'GET') {
 *       const out = dse.handleStageTimes(db, q.code);
 *       return send(res, out.status, out.json);
 *     }
 *
 * db لازم يدعم: exec(sql), prepare(sql).get/all/run — ده شغال مع
 * node:sqlite و better-sqlite3 زي بعض.
 */

// TRIP-06 / TRIP-10 (٢ يناير ٢٠٢٧، قرار محمد): مرحلتين التحرك كانوا ناقصين من موديل السواق —
//   «في الطريق للتحميل» (٦ في موديل المكتب) و«في الطريق للتسليم» (١٠/١١). النتيجة كانت إن «اتحركت —
//   في الطريق» على نقلة على المسار الجديد بيرجع ٤٠٩ STAGE_EVENTS_ACTIVE (مفيش ترجمة ليه)، والسواق يقف.
//   الاتنين بقوا مراحل بنفس الـendpoint ونفس الجدول driver_stage_events — مفيش مسار جديد.
const STAGES = ['depart_load', 'arrive_load', 'load_start', 'load_end', 'depart_drop', 'arrive_drop', 'unload_start', 'unload_end'];
// ربط مراحل السواق بمراحل المكتب (١٥ مرحلة) — عشان التتبع واللوحة يتكلموا نفس اللغة.
const OFFICE_STAGE_OF = { depart_load: 6, arrive_load: 7, load_start: 8, load_end: 8, depart_drop: 10, arrive_drop: 12, unload_start: 13, unload_end: 13 };
const ACTIONS = ['tap', 'ok', 'problem', 'upload'];
const NEEDS_STAGE = ['stage', 'problem', 'photo'];
// 2026-12-15: + إيصال الميزان (weigh) وإيصالات الطريق (receipts)
const SLOTS = ['cargo', 'bol', 'weigh', 'receipts'];
const PHOTO_STAGES = ['load_end', 'unload_end'];
// 2026-12-15 (قرار محمد): الصور الإلزامية على انتهاء التحميل/التفريغ = إيصال الميزان + إيصالات الطريق
const REQUIRED_SLOTS = ['weigh', 'receipts'];
// 2026-12-15 (قرار محمد، دوسة واحدة لكل مرحلة): المراحل التي ليس لها متطلبات ليس لها صف ok إطلاقًا — دوسة السائق وحدها تُنهيها.
const NO_REQ_STAGES = ['arrive_load', 'arrive_drop'];
const SLOT_AR = { cargo: 'صور البضاعة', bol: 'البوليصة', weigh: 'إيصال الميزان', receipts: 'إيصالات الطريق' };
const SLOT_CAP = { cargo: 6, bol: 3 };
const REASONS = ['الطريق مقفول','العربية عطلت','الشاحن غير جاهز','المستلم رفض الاستلام','وقفة جمارك','سبب تاني'];
const KINDS = ['stage', 'problem', 'note', 'photo', 'pod'];
const STAGE_AR = {
  depart_load: 'في الطريق للتحميل',
  arrive_load: 'الوصول للتحميل',
  load_start: 'بدء التحميل',
  load_end: 'انتهاء التحميل',
  arrive_drop: 'الوصول للتسليم',
  unload_start: 'بدء التفريغ',
  unload_end: 'انتهاء التفريغ',
  depart_drop: 'في الطريق للتسليم'
};

// الـDDL داخل الموديول (إضافات فقط: CREATE IF NOT EXISTS + عمود تفعيل المسار على operations)، لا ملف جانب الموديول.
const DDL = `-- driver_stage_events — أوقات «العطلة» الستة في تطبيق السواق
-- كل حدث بيوصل من الموبايل ومعه client_event_id، فإعادة المحاولة بتتصدّ هنا ومش بتتكرر.
CREATE TABLE IF NOT EXISTS driver_stage_events (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  client_event_id TEXT    NOT NULL UNIQUE,          -- مفتاح منع التكرار (من الموبايل)
  trip_code       TEXT    NOT NULL,
  stage           TEXT    NOT NULL,                 -- arrive_load | load_start | load_end | arrive_drop | unload_start | unload_end
  kind            TEXT    NOT NULL DEFAULT 'stage', -- stage | problem | note | photo | pod
  action          TEXT    NOT NULL,                 -- tap | ok | problem
  captured_at     TEXT    NOT NULL,                 -- ساعة الموبايل لحظة الضغط (ISO)
  received_at     TEXT    NOT NULL,                 -- ساعة السيرفر لما استلم (ISO)
  skew_s          INTEGER,                          -- فرق ساعة الموبايل عن السيرفر بالثواني
  actor TEXT, -- مستخدم السائق الذي سجّل الحدث
  device_id       TEXT,
  payload_json    TEXT,                              -- للصورة: slot (cargo|bol) + name + mime + size + sha256 + الملف على السيرفر
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_dse_trip_stage ON driver_stage_events(trip_code, stage, captured_at);
CREATE INDEX IF NOT EXISTS ix_dse_received   ON driver_stage_events(received_at);

-- الأوقات الستة لرحلة واحدة: أول ضغطة «tap» لكل مرحلة (أول وقت هو الحقيقي،
-- وأي ضغطة تانية بتفضل في الجدول للسجل والمراجعة).
-- هذا العمود هو المدخل الخاص بالبيانة/العطلة — والحساب نفسه قرار محمد، وليس هنا.
CREATE VIEW IF NOT EXISTS driver_stage_times AS
SELECT trip_code,
       MIN(CASE WHEN stage='arrive_load'  AND action='tap' THEN captured_at END) AS arrive_load_at,
       MIN(CASE WHEN stage='load_start'   AND action='tap' THEN captured_at END) AS load_start_at,
       MIN(CASE WHEN stage='load_end'     AND action='tap' THEN captured_at END) AS load_end_at,
       MIN(CASE WHEN stage='arrive_drop'  AND action='tap' THEN captured_at END) AS arrive_drop_at,
       MIN(CASE WHEN stage='unload_start' AND action='tap' THEN captured_at END) AS unload_start_at,
       MIN(CASE WHEN stage='unload_end'   AND action='tap' THEN captured_at END) AS unload_end_at,
       COUNT(*) AS events
FROM driver_stage_events
GROUP BY trip_code;
`;
const OVERRIDE_ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant'];
const OVERRIDE_MIN_REASON = 20;

function ensureOverrideSchema(db) {
  ensureReviewCols(db);
  const cols = new Set(db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
  if (!cols.has('stage_override_stages')) db.exec('ALTER TABLE operations ADD COLUMN stage_override_stages TEXT');
  if (!cols.has('stage_override_at')) db.exec('ALTER TABLE operations ADD COLUMN stage_override_at TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS stage_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_code TEXT NOT NULL, stage TEXT NOT NULL, reason TEXT NOT NULL,
    by_user TEXT, role TEXT, at TEXT NOT NULL, created_at TEXT NOT NULL)`);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS stage_overrides_uniq ON stage_overrides(trip_code, stage)');
}

function ensureReviewCols(db) {
  const cols = new Set(db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
  if (!cols.has('stage_review_reason')) db.exec('ALTER TABLE operations ADD COLUMN stage_review_reason TEXT');
  if (!cols.has('stage_review_at')) db.exec('ALTER TABLE operations ADD COLUMN stage_review_at TEXT');
  if (!cols.has('stage_review_stage')) db.exec('ALTER TABLE operations ADD COLUMN stage_review_stage TEXT');
  if (!cols.has('stage_review_notified_at')) db.exec('ALTER TABLE operations ADD COLUMN stage_review_notified_at TEXT');
}

function ensureSchema(db) {
  ensureOverrideSchema(db);
  db.exec(DDL);
  try { if (!db.prepare('PRAGMA table_info(operations)').all().some((c) => c.name === 'stage_events_on')) db.exec('ALTER TABLE operations ADD COLUMN stage_events_on INTEGER DEFAULT 0'); } catch (e) { console.error('dse ensure stage_events_on: ' + (e && e.message)); }
}

function bad(msg, code) { return { status: code || 400, json: { ok: false, error: msg } }; }

function stageTimes(db, tripCode) {
  const row = db.prepare(
    'SELECT arrive_load_at, load_start_at, load_end_at, arrive_drop_at, unload_start_at, unload_end_at FROM driver_stage_times WHERE trip_code = ?'
  ).get(tripCode) || {};
  const out = {};
  STAGES.forEach((s) => { if (row[s + '_at']) out[s] = row[s + '_at']; });
  return out;
}

function stageExtras(db, trip) {
  const photo_counts = {};
  db.prepare("SELECT stage, json_extract(payload_json,'$.slot') AS slot, COUNT(*) AS n FROM driver_stage_events WHERE trip_code = ? AND kind = 'photo' GROUP BY stage, slot").all(trip)
    .forEach((r) => { if (r.slot) (photo_counts[r.stage] = photo_counts[r.stage] || {})[r.slot] = r.n; });
  const problems = {};
  db.prepare("SELECT DISTINCT stage FROM driver_stage_events WHERE trip_code = ? AND kind = 'problem'").all(trip).forEach((r) => { problems[r.stage] = true; });
  const confirmed = {};
  db.prepare("SELECT DISTINCT stage FROM driver_stage_events WHERE trip_code = ? AND kind = 'stage' AND action = 'ok'").all(trip).forEach((r) => { confirmed[r.stage] = true; });
  // 2026-12-15 (main): تجاوز إداري مكتوب يقفل المرحلة ويُحسب منجزًا، لكن يبقى ظاهرًا كـ«مقفولة بتجاوز».
  const overrides = {};
  try { db.prepare('SELECT stage, reason, by_user, role, at FROM stage_overrides WHERE trip_code = ? ORDER BY id').all(trip).forEach((r) => { overrides[r.stage] = { reason: r.reason, by: r.by_user, role: r.role, at: r.at }; confirmed[r.stage] = true; }); } catch (e) { console.error('dse overrides read ' + trip + ': ' + (e && e.message)); }
  db.prepare("SELECT DISTINCT stage FROM driver_stage_events WHERE trip_code = ? AND kind = 'stage' AND action = 'tap'").all(trip).forEach((r) => { if (NO_REQ_STAGES.indexOf(r.stage) >= 0) confirmed[r.stage] = true; });
  // مرحلة التحميل/التفريغ ناقصة لو خانة صور فاضية ومفيش حدث مشكلة عليها
  const incomplete = {};
  // 2026-12-15 17:58 (main، مراجعة مستقلة): «ناقص» على المسار القديم تفضل بسلوكها القديم (٤ خانات + استثناء المشكلة)،
  // والسلوك الجديد (إيصال الميزان + إيصالات الطريق فقط) يتطبق على النقلات التي على مسار أحداث المراحل فقط.
  if (isActive(db, trip)) {
    PHOTO_STAGES.forEach((st) => { const pc = photo_counts[st] || {}; const miss = REQUIRED_SLOTS.filter((sl) => !(pc[sl] > 0)); if (miss.length && !overrides[st]) incomplete[st] = { missing: miss }; });
  } else {
    PHOTO_STAGES.forEach((st) => { const pc = photo_counts[st] || {}; if (!SLOTS.every((sl) => pc[sl] > 0) && !problems[st]) incomplete[st] = { missing: SLOTS.filter((sl) => !(pc[sl] > 0)) }; });
  }
  return { photo_counts, problems, confirmed, incomplete, overrides: overrides };
}

function handleStageTimes(db, tripCode) {
  if (!tripCode) return bad('لا يوجد كود رحلة');
  return { status: 200, json: Object.assign({ ok: true, trip_code: tripCode, stage_times: stageTimes(db, String(tripCode)) }, stageExtras(db, String(tripCode))) };
}

// سماحية النقلة: من النقلة، وإلا من الطلب، وإلا صفر (قرار محمد 2026-12-15: «افتراض الفرق صفر»).
// الدالة دي للبوابة بس ومابتلمسش حساب الفاتورة ولا تذاكر الميزان.
// حالات تذكرة الميزان التي تمنع القفل (نفس GATE في weighmatch) والتي تسمح به بعد قرار التشغيل.
const W_GATE = ['بانتظار تأكيد العميل', 'مرفوضة من العميل', 'بانتظار موافقة التشغيل', 'مرفوضة من التشغيل'];
// نفس سقف weighmatch — أي قيمة أكبر تُرفض، لا تُفسَّر بصمت
// مصدر واحد للسقف — لا رقم مكرر
const TOL_MAX = require('./weighmatch').TOL_MAX;
function weighStateOf(db, trip) {
  // 2026-12-15 (main، مراجعة): فشل القراءة ما يتحولش لحالة فاضية — البوابة تفشل مقفولة.
  const r = db.prepare('SELECT weigh_state FROM operations WHERE code=?').get(String(trip || '').toUpperCase());
  return r ? String(r.weigh_state || '') : '';
}

function weighOf(db, trip) {
  // 2026-12-15 18:12 (main، مراجعة مستقلة): فشل مقفول + مصدر واحد للسماحية (weighmatch.tolOf) + سقف TOL_MAX.
  try {
    const o = db.prepare('SELECT load_weight, unload_weight, weigh_tol, weigh_tol_frozen_at, offer, weigh_state FROM operations WHERE code=?').get(String(trip || '').toUpperCase());
    if (!o) return { error: 'no_operation', message: 'لا يوجد صف للنقلة في جدول operations' };
    const n = (v) => { if (v === null || v === undefined || v === '') return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
    const load = n(o.load_weight), unload = n(o.unload_weight);
    const tol = Number(require('./weighmatch').tolOf(o));
    if (!(tol >= 0 && tol <= TOL_MAX)) return { error: 'tol_invalid', message: 'سماحية النقلة غير منطقية: ' + tol, tol: tol, weigh_state: String(o.weigh_state || '') };
    if (load == null || unload == null) return { error: 'no_data', message: 'وزن التحميل أو التفريغ غير مسجَّل', load: load, unload: unload, tol: tol, weigh_state: String(o.weigh_state || '') };
    const diff = Math.round((load - unload) * 100) / 100;
    const allowed = Math.round(load * tol * 100) / 100;
    // 2026-12-15 (main، مراجعة): موافقة على فرق قديم ممنوعة تقفل فرق جديد.
    // التذكرة بتحفظ weight_diff وقت طلب التأكيد — لو اختلف عن الحساب الحالي، البوابة ترفض.
    // 2026-12-15 (main): فشل قراءة التذكرة ما يسكّتش الفحص — البوابة تفشل مقفولة.
    let tk;
    try { tk = db.prepare('SELECT weight_diff FROM weigh_tickets WHERE operation=?').get(String(trip || '').toUpperCase()); }
    catch (e) { return { error: 'ticket_check_failed', message: 'تعذر قراءة تذكرة الميزان: ' + String((e && e.message) || e), tol: tol, weigh_state: String(o.weigh_state || '') }; }
    if (tk && tk.weight_diff != null && Math.abs(Number(tk.weight_diff) - diff) > 1e-9) {
      return { error: 'diff_mismatch', message: 'الفرق المعتمد على التذكرة (' + tk.weight_diff + ') غير مطابق للفرق الحالي (' + diff + ') — التذكرة محتاجة تأكيد جديد', diff: diff, approved_diff: Number(tk.weight_diff), tol: tol, weigh_state: String(o.weigh_state || '') };
    }
    const out = Math.abs(diff) > allowed + 1e-9;
    return { load: load, unload: unload, tol: tol, diff: diff, allowed: allowed, out: out, state: out ? 'pending_approval' : 'ok', weigh_state: String(o.weigh_state || '') };
  } catch (e) { return { error: 'exception', message: String((e && e.message) || e) }; }
}

/* 2026-12-15 (main): شرط الإقفال التلقائي للمرحلة — كل بند ليه سبب مكتوب لو ما اتحققش.
   الصور بتيجي من بوابة الصور (weigh + receipts) قبل الوصول هنا.
   المطلوب كمان: كل جانب له حتت وزن مسجلة بصافي موجب، والوحدات لو طريقة الحساب بتقول كده،
   والعهدة ما تتحسمش في مرحلة غير «قبل التحرك» أو «بعد التحميل». */
function autoOkCheck(db, trip, stage) {
  const code = String(trip || '').toUpperCase();
  const reasons = [];
  const n = (v) => { if (v === null || v === undefined || v === '') return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
  const o = db.prepare('SELECT code, weigh_basis, load_units, unload_units FROM operations WHERE code=?').get(code);
  if (!o) return { ok: false, reasons: ['النقلة غير موجودة'] };
  for (const side of ['load', 'unload']) {
    const parts = db.prepare('SELECT net FROM weigh_parts WHERE operation=? AND side=?').all(code, side);
    if (!parts.length) reasons.push('لا توجد حتّات وزن مسجَّلة على ' + (side === 'load' ? 'التحميل' : 'التفريغ'));
    else if (parts.some((x) => !(n(x.net) > 0))) reasons.push('حتة وزن على ' + (side === 'load' ? 'التحميل' : 'التفريغ') + ' صافيها غير موجب');
  }
  const basis = String(o.weigh_basis || '');
  if (basis === 'وحدات' || basis === 'الاتنين') {
    if (n(o.load_units) == null) reasons.push('عدد وحدات التحميل غير مسجَّل وطريقة الحساب بالوحدات');
    if (n(o.unload_units) == null) reasons.push('عدد وحدات التفريغ غير مسجَّل وطريقة الحساب بالوحدات');
  }
  const CU_STAGES = ['before_move', 'after_load'];
  try {
    const cu = db.prepare("SELECT id, review FROM custody WHERE operation=? AND COALESCE(void,0)=0 AND COALESCE(review, ?) <> ?").all(code, "", "معتمد");
    if (cu.length && CU_STAGES.indexOf(String(stage || '')) < 0) reasons.push('عهدة غير مؤكدة وبتتحسم في مرحلة غير مسموحة');
  } catch (e) {
    // 2026-12-15 (main): فشل قراءة العهدة ما يعدّيش الفحص — البوابة تفشل مقفولة.
    return { ok: false, reasons: ['custody_check_failed: ' + String((e && e.message) || e)] };
  }
  return { ok: reasons.length === 0, reasons: reasons };
}

// DRIVER-STAGE-EVENTS-SILENT-CATCH: كان الـcatch بيرمي الخطأ في رد JSON بس
// (autoOk = { ok:false, error }) — مفيش سجل ولا علم على النقلة، فلو التطبيق تجاهل
// الحقل ده، مراجعة المرحلة مااتفتحش أبدًا ومحدش يعرف. دلوقتي الخطأ بيتسجل في التدقيق
// وبيتحط على النقلة كسبب مراجعة (fail-visible).
function markStageAutoError(db, trip, stage, e) {
  const msg = String((e && e.message) || e).slice(0, 200);
  const code = String(trip || '').toUpperCase();
  let flagged = false;
  try {
    db.prepare('UPDATE operations SET stage_review_reason=?, stage_review_at=?, stage_review_stage=? WHERE code=?')
      .run('فشل الفحص التلقائي للمرحلة: ' + msg, new Date().toISOString(), String(stage || ''), code);
    flagged = true;
  } catch (e2) { flagged = false; }
  try { require('./db').audit('system', 'driver_stage_auto_ok_error', 'operations', code, { stage: stage || null, err: msg, flagged: flagged }); } catch (e3) {}
  return { ok: false, error: msg, flagged: flagged };
}

function handleStageEvent(db, body, opts) {
  opts = opts || {};
  const now = opts.now || (() => new Date());
  if (!body || typeof body !== 'object') return bad('لا توجد بيانات في الطلب');

  const ceid = String(body.client_event_id || '').trim();
  const trip = String(body.trip_code || '').trim();
  const stage = String(body.stage || '').trim();
  const kind = String(body.kind || 'stage').trim();
  const action = String(body.action || '').trim();
  const capturedRaw = String(body.captured_at || '').trim();

  if (!ceid) return bad('الحدث بلا معرّف (client_event_id) — لن نستقبله');
  if (!trip) return bad('الحدث غير مرتبط برحلة');
  if (KINDS.indexOf(kind) < 0) return bad('نوع الحدث غير معروف: ' + kind);
  if (NEEDS_STAGE.indexOf(kind) >= 0 && STAGES.indexOf(stage) < 0) return bad('مرحلة غير معروفة: ' + stage);
  if (ACTIONS.indexOf(action) < 0) return bad('فعل غير معروف: ' + action);

  if (kind === 'problem' && REASONS.indexOf(String(body.payload && body.payload.reason || '')) < 0) return bad('سبب المشكلة يجب أن يكون من القايمة: ' + REASONS.join(' / '));
  const captured = new Date(capturedRaw);
  if (isNaN(captured)) return bad('وقت الحدث غير صالح');
  const nowD = now();
  const skewS = Math.round((nowD.getTime() - captured.getTime()) / 1000);
  if (skewS < -24 * 3600) return bad('وقت الحدث في المستقبل بأكتر من يوم — ساعة الموبايل غلط');

  // إعادة المحاولة: نفس client_event_id يرجع قبل أي حفظ ملف، فلا مرفق مكرر
  { const prev = db.prepare('SELECT id FROM driver_stage_events WHERE client_event_id = ?').get(ceid);
    if (prev) return { status: 200, json: Object.assign({ ok: true, deduped: true, id: prev.id, client_event_id: ceid, stage_times: stageTimes(db, trip) }, stageExtras(db, trip)) }; }
  /* بوابة الإثبات (قرار محمد 2026-12-15 عبر main ١٢:٤٠ و١٢:٣٧:٥٨ + مراجعة مستقلة):
     انتهاء التحميل/التفريغ ما بيقفلش من غير صور الإيصالات، والفرق اللي محتاج قرار المرحلة ما بتقفلش.
     الصور بتتحسب من القاعدة بس (مفيش عدّاد من الـpayload)، وأي شك في حساب الفرق = رفض صريح. */
  // 2026-12-15 18:12 (main): ممنوع صورة جوّه طلب حدث مرحلة — الصور بتيجي في طلب kind=photo منفصل،
  // حتى تقرأها البوابة من القاعدة لا من ادعاء في الـJSON.
  if (kind === 'stage' && body.payload && (body.payload.data || body.payload.sha256)) {
    return bad('تُرسل الصورة في طلب صورة منفصل (kind=photo)، لا مع حدث المرحلة');
  }
  // بند 494 (2026-12-17): نفس الحاجز على مسار الأحداث الجديد (مرحلة load_end = «تم التحميل»)
  if (kind === 'stage' && action === 'ok' && stage === 'load_end') {
    const _op = db.prepare('SELECT * FROM operations WHERE code = ?').get(trip);
    if (_op && require('./compute').clientTotal(_op) == null) {
      return { status: 409, json: { ok: false, code: 'CLIENT_PRICE_MISSING', error: 'سعر العميل غير محسوب على هذه الرحلة. لا يمكن تسجيل «تم التحميل» قبل تحديد التسعير.', error_en: 'Client price is not set for this trip.', stage_times: stageTimes(db, trip) } };
    }
  }
  // ٢ يناير ٢٠٢٧ (قرار محمد عبر main): «تم التسليم» على المسار الجديد لازم إقرار استلام المستلم —
  //   نفس شرط driver/status (driver.js:275 و347). الاسم في operations.recv_name، والتوقيع مرفق
  //   نوعه «توقيع المستلم» (نفس driver/receiver). الشرط على unload_end بس — أي مرحلة تانية زي ما هي.
  if (kind === 'stage' && action === 'ok' && stage === 'unload_end') {
    const _rr = db.prepare('SELECT recv_name, recv_sign FROM operations WHERE code = ?').get(trip) || {};
    const _nmIn = String(body.recv_name || body.receiver_name || '').trim().slice(0, 120);
    if (_nmIn && !String(_rr.recv_name || '').trim()) {
      db.prepare('UPDATE operations SET recv_name = ? WHERE code = ?').run(_nmIn, trip);
    }
    const _sign = String(body.recv_sign || body.sign || '').trim();
    if (_sign && !String(_rr.recv_sign || '').trim() && typeof opts.storeSignature === 'function') {
      const _stored = opts.storeSignature({ name: body.sign_name || 'recv-sign.png', trip: trip, recv_name: _nmIn }, _sign);
      if (_stored) db.prepare('UPDATE operations SET recv_sign = ? WHERE code = ?').run(_stored, trip);
    }
    const _nm = String(_nmIn || _rr.recv_name || '').trim();
    if (!_nm) {
      return { status: 400, json: { ok: false, code: 'RECV_NAME_REQUIRED', stage: stage,
        error: 'اكتب اسم المستلم في «إقرار استلام المستلم» قبل تسجيل التسليم',
        error_en: 'Recipient name is required before recording delivery',
        stage_times: stageTimes(db, trip) } };
    }
  }
  if (kind === 'stage' && action === 'ok' && PHOTO_STAGES.indexOf(stage) >= 0) {
    const ex0 = stageExtras(db, trip);
    const pc0 = ex0.photo_counts[stage] || {};
    const missing = REQUIRED_SLOTS.filter((sl) => !(pc0[sl] > 0));
    if (missing.length) {
      return { status: 409, json: { ok: false, code: 'PHOTOS_REQUIRED', stage: stage, missing_slots: missing, error: 'المرحلة ما تتقفلش من غير: ' + missing.map((sl) => SLOT_AR[sl] || sl).join(' + ') + '. صوّرها في طلب صورة منفصل (kind=photo) وبعدين اضغط تم.', photo_counts: ex0.photo_counts } };
    }
    if (stage === 'unload_end') {
      const w = weighOf(db, trip);
      const st = String((w && w.weigh_state) || weighStateOf(db, trip) || '');
      const inGate = W_GATE.indexOf(st) >= 0;
      const decided = st === 'معتمدة من التشغيل' || st === 'قفل تلقائي — بدون تأكيد العميل' || st === 'مؤكدة';
      if (st === 'مرفوضة من العميل' || st === 'مرفوضة من التشغيل') {
        return { status: 409, json: { ok: false, code: 'WEIGH_REJECTED', stage: stage, weigh_state: st, state: 'pending_approval', state_ar: 'مستنية موافقة', weigh: w, error: 'الكميات مرفوضة (' + st + '). لو الوزن اتسجل غلط: سجّله تاني من شاشة الكمية (السواق أو المكتب) — التذكرة تتصفّر وتطلب تأكيد جديد، وبعدها المرحلة تتقفل.' } };
      }
      if (inGate) {
        return { status: 409, json: { ok: false, code: 'WEIGH_WAIT_DECISION', stage: stage, weigh_state: st, state: 'pending_approval', state_ar: 'مستنية موافقة', weigh: w, error: 'المرحلة مستنية قرار على فرق الكمية (الحالة: ' + st + '). التشغيل يقرر من شاشة الكمية، وبعدها المرحلة تتقفل.' } };
      }
      if (!w || w.error) {
        return { status: 409, json: { ok: false, code: 'WEIGH_CHECK_FAILED', stage: stage, reason: (w && w.error) || 'unknown', weigh: w || null, error: 'تعذر التحقق من فرق الكمية (' + ((w && w.message) || 'سبب غير معروف') + ') — المرحلة لن تُقفل بدون تحقق.' } };
      }
      if (w.out === true && !decided) {
        return { status: 409, json: { ok: false, code: 'WEIGH_OUT_OF_TOLERANCE', stage: stage, state: 'pending_approval', state_ar: 'مستنية موافقة', weigh: w, error: 'فرق الكمية ' + w.diff + ' كجم والمسموح ' + w.allowed + ' كجم (السماحية ' + Math.round(w.tol * 100000) / 1000 + '%). السواق يفتح تذكرة ميزان من شاشة الكمية، العميل يأكد، والتشغيل يقرر.' } };
      }
    }
  }
  /* الملفات: بنفك الترميز، بنحسب البصمة، وبنحفظ الملف لو السيرفر وفّر لنا مكان.
     اللي بيتخزن في الصف هو الوصف بس — مش محتوى الصورة. */
  let payloadForDb = body.payload || null;
  if (body.payload && body.payload.data) {
    const buf = Buffer.from(String(body.payload.data), 'base64');
    if (!buf.length) return bad('الملف فاضي');
    if (buf.length > 20 * 1024 * 1024) return bad('الملف كبير جداً (الحد ٢٠ ميجا)');
    const sha = require('crypto').createHash('sha256').update(buf).digest('hex');
    const slot = body.payload.slot || null;
    if (kind === 'photo' && PHOTO_STAGES.indexOf(stage) >= 0 && SLOTS.indexOf(slot) < 0) return bad('نوع الصورة غير معروف (بضاعة / بوليصة / إيصال ميزان / إيصالات طريق)');
    if (kind === 'photo' && SLOT_CAP[slot] != null) {
      const n = db.prepare("SELECT COUNT(*) AS n FROM driver_stage_events WHERE trip_code = ? AND stage = ? AND kind = 'photo' AND json_extract(payload_json,'$.slot') = ?").get(trip, stage, slot).n;
      if (n >= SLOT_CAP[slot]) return bad('وصلت للحد الأقصى من الصور (' + SLOT_CAP[slot] + ') لخانة ' + (slot === 'cargo' ? 'البضاعة' : 'البوليصة'));
    }
    const meta = { slot: slot, name: body.payload.name || null, mime: body.payload.mime || null, size: buf.length, sha256: sha };
    if (typeof opts.saveFile === 'function') {
      try { meta.stored_as = opts.saveFile(meta, buf) || null; }
      catch (e) { return bad('تعذر حفظ الملف: ' + (e && e.message ? e.message : '')); }
    }
    payloadForDb = meta;
  }

  /* منع التكرار: نفس client_event_id = نفس الحدث، مهما اتبعت كام مرة */
  const ins = db.prepare(
    `INSERT OR IGNORE INTO driver_stage_events
       (client_event_id, trip_code, stage, kind, action, captured_at, received_at, skew_s, actor, device_id, payload_json)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    ceid, trip, stage, kind, action, captured.toISOString(), nowD.toISOString(),
    skewS, opts.actor || null, body.device_id || null,
    payloadForDb ? JSON.stringify(payloadForDb) : null
  );

  const deduped = ins && (ins.changes === 0);
  // STAGE-EVENTS-MIRROR (٢ يناير ٢٠٢٧، قرار محمد: «موديل المكتب هو المرجع»): أحداث السواق كانت بتتكتب في
  //   driver_stage_events بس، فـop_stage_events (اللي المكتب وstageguard بيقروا منه) مابيشوفهاش ⇒ المرحلة
  //   تتسجل والسيرفر يرد ٢٠٠ والزرار اللي بعدها يفضل مقفول، وحالة النقلة مابتتقدمش أبدًا (فضلت «جاري التنفيذ»
  //   بعد التحميل والتفريغ). المرآة دي بتكتب الحدث في op_stage_events بنفس rec() بتاعة المكتب، وبتقدم الحالة
  //   لقدام بس (STATUS_OF) — مش بترجعها لورا أبدًا.
  if (!deduped && kind === 'stage' && action === 'ok') {
    try {
      const SGm = require('./stages');
      const office = OFFICE_STAGE_OF[stage];
      if (office && !SGm.has(trip, office)) {
        SGm.rec(trip, office, { user: opts.actor || 'system', role: 'driver', event_at: captured.toISOString(), reason: 'من تطبيق السواق (' + stage + ')' });
        const to = SGm.STATUS_OF[office];
        if (to) { const cur = db.prepare('SELECT status FROM operations WHERE code=?').get(trip) || {}; const rank = SGm.STATUS_STAGE || {};
          if ((rank[to] || 0) >= (rank[String(cur.status || '')] || 0)) db.prepare('UPDATE operations SET status=? WHERE code=?').run(to, trip); }
        try { require('./db').bump(); } catch (e2) { }
      }
    } catch (e3) { try { require('./auditfail').write({ action: 'stage_mirror_failed', entity: 'operations', entity_id: trip, detail: { stage: stage } }, e3); } catch (x) { } }
  }
  const row = db.prepare('SELECT id FROM driver_stage_events WHERE client_event_id = ?').get(ceid);

  /* 2026-12-15 (main): نتيجة المرحلة — لو الشرط اتحقق بنسجل قفل تلقائي بمعرّف ثابت،
     ولو ما اتحققش بنكتب السبب على النقلة وبتدخل قايمة «واقف ومحتاج قرار»، ومش بتتحسب منجزة. */
  let autoOk = null;
  // 2026-12-15 (main): الفحص للمراحل التي لها متطلبات فقط (load_end/unload_end).
  // المراحل الأخرى (arrive_load/arrive_drop/...) تُقفل عاديًا دون وضع علَم مراجعة على النقلة.
  if (kind === 'stage' && action === 'ok' && !deduped && PHOTO_STAGES.indexOf(stage) >= 0) {
    try {
      ensureReviewCols(db);
      const chk = autoOkCheck(db, trip, stage);
      const stamp = nowD.toISOString();
      if (chk.ok) {
        db.prepare('UPDATE operations SET stage_review_reason=NULL, stage_review_at=NULL, stage_review_stage=NULL, stage_review_notified_at=NULL WHERE code=?').run(String(trip).toUpperCase());
        const autoId = 'auto-ok:' + String(trip).toUpperCase() + ':' + stage;
        db.prepare(`INSERT OR IGNORE INTO driver_stage_events
           (client_event_id, trip_code, stage, kind, action, captured_at, received_at, skew_s, actor, device_id, payload_json)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(autoId, String(trip).toUpperCase(), stage, 'stage', 'auto_ok', stamp, stamp, 0, 'النظام (قفل تلقائي)', null, null);
        autoOk = { ok: true, id: autoId };
      } else {
        db.prepare('UPDATE operations SET stage_review_reason=?, stage_review_at=?, stage_review_stage=? WHERE code=?').run(chk.reasons.join(' · '), stamp, stage, String(trip).toUpperCase());
        autoOk = { ok: false, reasons: chk.reasons };
      }
    } catch (e) {
      autoOk = markStageAutoError(db, trip, stage, e);
    }
  }

  return {
    status: 200,
    json: {
      ok: true,
      deduped: !!deduped,
      id: row ? row.id : null,
      client_event_id: ceid,
      stage_times: stageTimes(db, trip),
      photo_counts: stageExtras(db, trip).photo_counts,
      problems: stageExtras(db, trip).problems,
      confirmed: stageExtras(db, trip).confirmed,
      incomplete: stageExtras(db, trip).incomplete,
      auto_ok: autoOk
    }
  };
}

/* استعلام للمراجعة: كام رحلة عندها كام وقت من الستة — بيورّي حجم المخزون اللي مش هيتحسب */
const COVERAGE_SQL = `
SELECT
  COUNT(*) AS trips_with_events,
  SUM(CASE WHEN arrive_load_at  IS NOT NULL THEN 1 ELSE 0 END) AS has_arrive_load,
  SUM(CASE WHEN load_start_at   IS NOT NULL THEN 1 ELSE 0 END) AS has_load_start,
  SUM(CASE WHEN load_end_at     IS NOT NULL THEN 1 ELSE 0 END) AS has_load_end,
  SUM(CASE WHEN arrive_drop_at  IS NOT NULL THEN 1 ELSE 0 END) AS has_arrive_drop,
  SUM(CASE WHEN unload_start_at IS NOT NULL THEN 1 ELSE 0 END) AS has_unload_start,
  SUM(CASE WHEN unload_end_at   IS NOT NULL THEN 1 ELSE 0 END) AS has_unload_end
FROM driver_stage_times`;

// أوقات المراحل للعرض على شاشة السواق. المسار الجديد: وقت الضغطة من الموبايل (captured_at) + فرق ساعة الموبايل.
// المسار القديم: وقت السيرفر من op_stage_events (لا وقت ضغطة مسجل أصلًا) — ويُسمى كذلك صريحًا.
const SKEW_WARN_S = 300;
const OLD_STAGE_MAP = { 7: 'arrive_load', 8: 'load_end', 12: 'arrive_drop', 13: 'unload_end' };
function stageTimesFor(db, tripCode) {
  const code = String(tripCode || '').trim();
  const out = { source: null, times: {}, skew_s: {}, warn: [] };
  if (!code) return out;
  if (isActive(db, code)) {
    out.source = 'device';
    try {
      for (const r of db.prepare("SELECT stage, captured_at, skew_s FROM driver_stage_events WHERE trip_code=? AND kind='stage' AND action='tap' ORDER BY captured_at, id").all(code)) {
        if (out.times[r.stage]) continue;
        out.times[r.stage] = r.captured_at;
        if (r.skew_s != null) out.skew_s[r.stage] = Number(r.skew_s);
      }
    } catch (e) { console.error('dse stageTimes device ' + code + ': ' + (e && e.message)); }
    for (const st of Object.keys(out.skew_s)) if (Math.abs(out.skew_s[st]) > SKEW_WARN_S) out.warn.push(st);
    return out;
  }
  out.source = 'server';
  try {
    for (const r of db.prepare("SELECT stage, event_at FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0 ORDER BY event_at, id").all(code)) {
      const nm = OLD_STAGE_MAP[+r.stage]; if (!nm || out.times[nm]) continue;
      out.times[nm] = r.event_at;
    }
  } catch (e) { console.error('dse stageTimes server ' + code + ': ' + (e && e.message)); }
  return out;
}

// تفعيل المسار الجديد على رحلة: مفتاح عام في settings (stage_events_default، الافتراضي مقفول، المالك بس) أو عمود الرحلة stage_events_on
// 2026-12-15 (main، تنفيذ قرار محمد «سيبهم»): الإعداد العام بيتقرا وقت إنشاء النقلة بس.
// المصدر الوحيد لتفعيل نقلة هو عمودها stage_events_on — حتى لا يشغّل فتح الإعداد الـ٢٥٧ القديمة.
function defaultOn(db) {
  // 2026-12-15 (main): فشل قراءة الإعداد = مقفول بهدوء، لا استثناء يوقف إنشاء النقلة.
  try {
    const r = db.prepare('SELECT v FROM settings WHERE k = ?').get('stage_events_default');
    if (!r) return false;
    let v = r.v;
    try { v = JSON.parse(v); } catch (e) { console.error('dse default flag parse: ' + (e && e.message)); }
    return v === true || v === 'on' || v === 1 || v === '1';
  } catch (e) { console.error('dse default flag read: ' + (e && e.message)); return false; }
}

function isActive(db, tripCode) {
  // 2026-12-15 (main): كان «الفشل مقفول بهدوء» — أي خطأ قراءة = المسار غير نشط.
  // 2026-12-23 (أمر main): ده كان **فتح على العطل**: النقلة تتعامل كأنها على المسار القديم،
  // فمتطلبات المسار الجديد (صور · عداد · تسلسل المراحل) تتخطى بهدوء. بقت fail-closed:
  // خطأ القراءة = المسار نشط (منع) + سطر في سجل الحركة بدل الصمت.
  try {
    const o = db.prepare('SELECT stage_events_on FROM operations WHERE code = ?').get(String(tripCode));
    return !!(o && Number(o.stage_events_on) === 1);
  } catch (e) {
    // fail-closed: مش عارفين النقلة على أنهي مسار ⇒ نتعامل معاها كأنها على الجديد (منع)
    try { require('./auditfail').write({ action: 'stage_path_read_failed', entity: 'operations', entity_id: String(tripCode) }, e); } catch (x) {}
    try { console.error('dse isActive read ' + String(tripCode) + ': ' + (e && e.message)); } catch (x) {}
    return true;
  }
}

// مسار الأدمن: POST /api/stage-events/activate { code, on } بيضبط operations.stage_events_on على رحلة (أدمن أو مدير تنفيذي بس)
async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'stage-events') return false;
  if (!u) throw forbid('سجّل الدخول');
  // 2026-12-15 (main، مراجعة): بوابة الدور على الراوتر نفسه. التجاوز وحده يأخذ أدواره الأوسع من داخل فرعه.
  const isOverrideReq = method === 'POST' && (p[1] === 'override' || p[1] === 'driver-weight');
  if (!isOverrideReq && !['admin', 'executive'].includes(u.role)) throw forbid('تفعيل أحداث المراحل للأدمن والمدير التنفيذي فقط');
  const D = require('./db'); ensureSchema(D.db);
  /* 2026-12-15 (main، قرار محمد): تجاوز إداري مكتوب بيقفل مرحلة ناقصة.
     مش استثناء صامت: سبب ≥٢٠ حرف + مين وافق + الدور + الوقت + صف في stage_overrides + سطر تدقيق،
     والمرحلة تتحسب منجزة لكن النقلة تفضل معلّمة إنها اتقفلت بتجاوز. */
  /* DRV-WEIGHT-PENDING (قرار محمد ٢٨ ديسمبر ٢٠٢٦ — «ب»): تأكيد وزن السواق من التشغيل.
     الكتابة على weigh_tickets.drv_* بحالة pending، والفرق مايتحسبش من وزن السواق قبل التأكيد. */
  if (method === 'POST' && p[1] === 'driver-weight') {
    const b = (await readBody(req, 8000)) || {};
    const code = String(b.code || b.op || '').trim().toUpperCase();
    if (!code) throw bad('اكتب كود الرحلة');
    try { return send(res, 200, require('./weigh').decideDriverWeight({ op: code, ok: b.ok === true, note: b.note, user: u })), true; }
    catch (e) {
      if (e.status === 404) throw nf(e.message);
      if (e.status === 403) throw forbid(e.message);
      if (e.status === 409 || e.status === 400) return send(res, e.status, { error: e.message, error_en: e.en || require('./errtext').en(e.message) }), true;
      throw bad(e.message);
    }
  }
  if (method === 'POST' && p[1] === 'override') {
    const isOwnerU = (() => { try { return require('./itperms').isOwner(u); } catch (e) { return false; } })();
    if (OVERRIDE_ROLES.indexOf(String(u.role || '')) < 0 && !isOwnerU) throw forbid('تجاوز إغلاق المرحلة للتشغيل ومدير التشغيل والحسابات والإدارة فقط');
    const b = (await readBody(req, 8000)) || {};
    const code = String(b.code || '').trim().toUpperCase();
    const stage = String(b.stage || '').trim();
    const reason = String(b.reason || '').trim();
    if (!code) throw bad('اكتب كود الرحلة');
    if (PHOTO_STAGES.indexOf(stage) < 0) throw bad('التجاوز للمراحل التي لها متطلبات فقط: ' + PHOTO_STAGES.join(' / '));
    if (reason.length < OVERRIDE_MIN_REASON) { const e = bad('سبب التجاوز إجباري (' + OVERRIDE_MIN_REASON + ' حرف على الأقل) وبيتسجل في سجل التدقيق'); e.code = 'OVERRIDE_REASON_SHORT'; throw e; }
    const o = D.db.prepare('SELECT code, status, stage_override_stages, stage_review_reason, stage_review_stage FROM operations WHERE code=?').get(code);
    if (!o) throw nf('الرحلة غير موجودة');
    if (['مقفلة مالياً', 'ملغاة'].indexOf(String(o.status || '')) >= 0) { const e = bad('النقلة ' + String(o.status || '') + ' — لا يوجد تجاوز عليها.'); e.code = 'OVERRIDE_CLOSED_TRIP'; throw e; }
    if (!isActive(D.db, code)) { const e = bad('هذه الرحلة ليست على مسار أحداث المراحل — التجاوز للمسار الجديد فقط'); e.code = 'OVERRIDE_NOT_ACTIVE'; throw e; }
    const already = D.db.prepare('SELECT id FROM stage_overrides WHERE trip_code=? AND stage=?').get(code, stage);
    if (already) { const e = bad('تم تجاوز هذه المرحلة بالفعل — لا تجاوز آخر'); e.code = 'OVERRIDE_EXISTS'; throw e; }
    // 2026-12-15 (main، مراجعة): التجاوز لمرحلة ناقصة فعلًا فقط — لا علَم على مرحلة مكتملة.
    const ex0 = stageExtras(D.db, code);
    // 2026-12-15 (main، مراجعة): الحجب ليس صورًا فقط — سبب المراجعة (وزن/وحدات/عهدة) يحجب المرحلة أيضًا.
    const blocked = !!ex0.incomplete[stage] || (String(o.stage_review_stage || '') === stage && !!o.stage_review_reason);
    if (!blocked) { const e = bad('هذه المرحلة غير محجوبة — لا يوجد ما يُتجاوز'); e.code = 'OVERRIDE_STAGE_COMPLETE'; throw e; }
    const stamp = D.now();
    const list = String(o.stage_override_stages || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (list.indexOf(stage) < 0) list.push(stage);
    let added = 0;
    D.tx(() => {
      const ins = D.db.prepare('INSERT OR IGNORE INTO stage_overrides(trip_code, stage, reason, by_user, role, at, created_at) VALUES(?,?,?,?,?,?,?)')
        .run(code, stage, reason.slice(0, 300), u.username || '', u.role || '', stamp, stamp);
      added = (ins && ins.changes) || 0;
      if (!added) return;
      D.db.prepare('UPDATE operations SET stage_override_stages=?, stage_override_at=? WHERE code=?').run(list.join(','), stamp, code);
      D.db.prepare('INSERT OR IGNORE INTO driver_stage_events (client_event_id, trip_code, stage, kind, action, captured_at, received_at, skew_s, actor, device_id, payload_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run('override:' + code + ':' + stage, code, stage, 'stage', 'ok', stamp, stamp, 0, 'النظام (تجاوز إداري)', null, JSON.stringify({ override: true, by: u.username || '', role: u.role || '', reason: reason.slice(0, 300) }));
      D.audit(u.username || '', 'stage_override', 'operations', code, { stage: stage, reason: reason.slice(0, 300), role: u.role || '' });
    });
    if (!added) { const e = bad('تم تجاوز هذه المرحلة بالفعل — لا تجاوز آخر'); e.code = 'OVERRIDE_EXISTS'; throw e; }
    return send(res, 200, { ok: true, stage: stage, at: stamp, by: u.username || '', stages: list, extras: stageExtras(D.db, code) }), true;
  }

  if (method === 'POST' && p[1] === 'activate') {
    if (!['admin', 'executive'].includes(u.role)) throw forbid('تفعيل أحداث المراحل للأدمن والمدير التنفيذي فقط');
    const b = (await readBody(req, 4000)) || {}; const code = String(b.code || '').trim().toUpperCase(); if (!code) throw bad('اكتب كود الرحلة');
    // 2026-12-15 (main): التفعيل اليدوي لنقلة بعينها استثناء صريح لقرار «القديمة تفضل زي ما هي» —
    // يلزم سبب مكتوب وسطر تدقيق، لا زر عادي يُضغط بالخطأ.
    const reason = String(b.reason || '').trim();
    if (reason.length < 10) throw bad('سبب تفعيل أو إلغاء المسار على نقلة موجودة إجباري (١٠ أحرف على الأقل) — يُسجَّل في سجل التدقيق');
    const o = D.db.prepare('SELECT code, status, stage_events_on FROM operations WHERE code=?').get(code); if (!o) throw nf('الرحلة غير موجودة');
    if (['مقفلة مالياً', 'ملغاة'].indexOf(String(o.status || '')) >= 0) throw bad('النقلة ' + String(o.status || '') + ' — لا يوجد تغيير مسار عليها');
    const on = b.on === false || b.on === 0 || b.on === '0' ? 0 : 1;
    // 2026-12-15 (main): التفعيل وسطر التدقيق في معاملة واحدة — إن فشل التدقيق، فلا تفعيل.
    D.tx(() => {
      // 2026-12-15 (main، مراجعة): UPDATE خام بدل D.update — مسار التفعيل ما يعتمدش على أي معاملة جوّه D.update.
      const _up = D.db.prepare('UPDATE operations SET stage_events_on=? WHERE code=?').run(on, code);
      if (!_up || !_up.changes) throw nf('الرحلة غير موجودة');
      // إلغاء كاش الإصدار: D.update كان بينادي bump، والـUPDATE الخام لازم يناديه بنفسه.
      D.bump();
      D.audit(u.username || '', on ? 'stage_events_activate' : 'stage_events_deactivate', 'operations', code, { reason: reason.slice(0, 300), before: Number(o.stage_events_on || 0), after: on });
    });
    return send(res, 200, { ok: true, code, stage_events_on: on, before: Number(o.stage_events_on || 0) }), true;
  }
  throw nf();
}

// UI-149 (٣١ ديسمبر ٢٠٢٦): مكافئ حرفي بين حالة المسار القديم ومرحلة المسار الجديد.
// الويب مفيهوش شاشة المسار الجديد، فالضغطة اللي ليها **نفس** المرحلة بالحرف بتتحول لحدث مرحلة.
// اللي مالوش مكافئ حرفي (زي «في الطريق» — مش مرحلة في المسار الجديد) بيرجع null ⇒ ٤٠٩ زي دلوقتي، مفيش حدث مخترع.
const LEGACY_STATUS_STAGE = { 'تم التحميل': 'load_end', 'تم التسليم': 'unload_end', 'في الطريق': 'depart_drop' };   // TRIP-10: «اتحركت — في الطريق» بقى له مرحلة ⇒ مفيش ٤٠٩
function legacyStatusStage(status) {
  const st = String(status == null ? '' : status).trim();
  return LEGACY_STATUS_STAGE[st] || null;
}

module.exports = { OFFICE_STAGE_OF, markStageAutoError, route, isActive, defaultOn, SLOT_CAP, PHOTO_STAGES, STAGES, STAGE_AR, ensureSchema, handleStageEvent, legacyStatusStage, LEGACY_STATUS_STAGE, handleStageTimes, stageTimes, stageTimesFor, stageExtras, OVERRIDE_ROLES, OVERRIDE_MIN_REASON, SKEW_WARN_S, COVERAGE_SQL };
