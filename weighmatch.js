'use strict';
/* ================= مطابقة كمية التحميل مع التفريغ — قرار محمد ٩ ديسمبر ٢٠٢٦ =================
 * التصميم المعتمد (قرار Main ٩ ديسمبر ١٠:٥٦ ص):
 *  ١) تذكرة ميزان بالصورتين: صورة وزن التحميل وصورة وزن التفريغ، الاتنين إجباريين.
 *  ٢) السواق يسجل الكميتين من تطبيقه، والعميل يأكد على الشاشة.
 *  ٣) الفرق خارج نسبة السماح بيمنع قفل النقلة وإصدار الفاتورة لحد ما التشغيل يوافق بسبب مكتوب.
 *  ٤) لو العميل ما ردش ٢٤ ساعة والنقلة جوّه السماح: قفل تلقائي بتعليم «بدون تأكيد العميل».
 *     الفرق خارج السماح ما بيتقفلش تلقائي أبداً — القرار (أ).
 *  ٥) نسبة السماح decimal fraction (0.003 = ٠٫٣٪) على الطلب (offers)، إجبارية عند الإرسال،
 *     بتتنسخ على النقلة وقت فتحها، والعميل يعدّلها لحد ما النقلة تبدأ بس.
 * الحساب ما اتغيّرش: الفاتورة على (tons) زي ما هي، والعجز على c_short/s_short زي ما هو.
 * الموديول ده بيستخدم أعمدة load_weight / unload_weight الموجودة أصلاً، وما بيلمسش أي حساب.
 */
const D = require('./db'), K = require('./compute'), M = require('./meta'), EX = require('./extras'), NT = require('./notify'), SC = require('./scope'), PT = require('./portal');

const W = {
  WAIT_CLIENT: 'بانتظار تأكيد العميل',
  OK: 'مؤكدة',
  CLIENT_REJ: 'مرفوضة من العميل',
  WAIT_OPS: 'بانتظار موافقة التشغيل',
  OPS_OK: 'معتمدة من التشغيل',
  OPS_REJ: 'مرفوضة من التشغيل',
  AUTO: 'قفل تلقائي — بدون تأكيد العميل',
};
const GATE = new Set([W.WAIT_CLIENT, W.CLIENT_REJ, W.WAIT_OPS, W.OPS_REJ]);   // حالات بتمنع القفل والفاتورة
const KIND_LOAD = 'تذكرة ميزان — وزن التحميل';
const KIND_UNLOAD = 'تذكرة ميزان — وزن التفريغ';
const TOL_MAX = 0.1;            // سقف منطقي ١٠٪ — حماية من غلطة إدخال
const AUTO_HOURS = 24;
const OPS_ROLES = ['operations', 'accountant', 'admin', 'executive'];
const r2 = (n) => Math.round(n * 100) / 100;
// الحمولة المسموحة للعربية بالطن: payload_tons لو مسجلة، وإلا (الإجمالي − الفارغ) بالكيلو ÷ ١٠٠٠
function payloadOf(truck) {
  if (!truck) return null;
  try {
    const t = D.db.prepare('SELECT payload_tons, gross_kg, empty_kg FROM trucks WHERE code=?').get(String(truck));
    if (!t) return null;
    const p = Number(t.payload_tons);
    if (Number.isFinite(p) && p > 0) return Math.round(p * 1000) / 1000;
    const g = Number(t.gross_kg), e = Number(t.empty_kg);
    if (Number.isFinite(g) && Number.isFinite(e) && g > e) return Math.round((g - e) / 10) / 100;   // كجم → طن بمقاربة سنت
    return null;
  } catch (err) { return null; }
}

const nn = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const pctOf = (v) => Math.round(Number(v) * 100000) / 1000;   // 0.003 → 0.3
const today = () => K.todayISO();
const who = (u) => (u && (u.name || u.username)) || 'مستخدم';

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS weigh_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL UNIQUE, offer TEXT, client TEXT, driver TEXT,
    tol REAL, load_weight REAL, unload_weight REAL, weight_diff REAL, allowed REAL,
    load_photo INTEGER, unload_photo INTEGER, load_at TEXT, unload_at TEXT, load_by TEXT, unload_by TEXT,
    state TEXT NOT NULL DEFAULT '', requested_at TEXT,
    client_decision TEXT, client_at TEXT, client_by TEXT, client_note TEXT,
    ops_decision TEXT, ops_at TEXT, ops_by TEXT, ops_note TEXT, auto_at TEXT,
    created_at TEXT, updated_at TEXT)`);
  const add = (tbl, cols) => { try { const have = new Set(D.db.prepare(`PRAGMA table_info("${tbl}")`).all().map(r => r.name));
    for (const c of cols) if (!have.has(c[0])) D.db.exec(`ALTER TABLE "${tbl}" ADD COLUMN "${c[0]}" ${c[1]}`); } catch (e) { console.error('weighmatch alter ' + tbl, e.message); } };
  // 2026-12-15 18:02 (main): لحظة تثبيت السماحية على النقلة ومين ثبّتها
  add('operations', [['weigh_tol_frozen_at', 'TEXT'], ['weigh_tol_frozen_by', 'TEXT'], ['weigh_tol_started_by', 'TEXT']]);
  add('operations', [['weigh_state', 'TEXT'], ['weigh_tol', 'REAL'], ['weigh_requested_at', 'TEXT'], ['weigh_client', 'TEXT'], ['weigh_client_at', 'TEXT'], ['weigh_client_by', 'TEXT'], ['weigh_client_note', 'TEXT'], ['weigh_ops', 'TEXT'], ['weigh_ops_at', 'TEXT'], ['weigh_ops_by', 'TEXT'], ['weigh_ops_note', 'TEXT'], ['weigh_auto_at', 'TEXT']]);
  add('offers', [['weigh_tol', 'REAL']]);
  add('operations', [['weigh_skip', 'TEXT'], ['weigh_skip_at', 'TEXT'], ['weigh_skip_by', 'TEXT']]);   // استثناء «مش محتاجة ميزان» بسبب مسجل
  add('operations', [['weigh_verify_open', 'INTEGER']]);   //   add('operations', [['weigh_verify_open', 'INTEGER']]);   // طلب تحقق من الوزن من العميل لا يزال مفتوحًا
  add('operations', [['weigh_on', 'INTEGER'], ['weigh_on_at', 'TEXT'], ['weigh_on_by', 'TEXT'], ['weigh_on_note', 'TEXT']]);   // تفعيل المطابقة لكل نقلة (قرار محمد ٩ ديسمبر ٢٠٢٦): المفتاح العام افتراضي مقفول، والتحكم العملي لكل نقلة
  D.db.exec(`CREATE TABLE IF NOT EXISTS weigh_verify (
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL,
    note TEXT, status TEXT NOT NULL DEFAULT 'مفتوح', by TEXT, at TEXT,
    decision TEXT, decision_note TEXT, decided_by TEXT, decided_at TEXT)`);
  // الجرار بيتوزن على أكتر من حتة: كل حتة ليها قائم وفارغ وصافي وصورة، وصافي الجانب = مجموع الحتت
  D.db.exec(`CREATE TABLE IF NOT EXISTS weigh_parts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, side TEXT NOT NULL, seq INTEGER,
    gross REAL, tare REAL, net REAL, photo INTEGER, at TEXT, by TEXT, created_at TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS weigh_parts_op ON weigh_parts(operation, side)'); } catch (e) { console.error('weigh index: ' + (e && e.message)); }
  add('weigh_parts', [['mode', 'TEXT']]);
  add('weigh_parts', [['units', 'INTEGER']]);   // عدد الوحدات المسجّل مع كل حتة وزن (اختياري) — قرار محمد ٩ ديسمبر ٢٠٢٦
  add('operations', [['load_units', 'INTEGER'], ['unload_units', 'INTEGER'], ['weigh_basis', 'TEXT']]);   // أساس المطابقة لكل نقلة: وزن / وحدات / الاتنين   // gross = صافي محسوب من قائم/فارغ، net = صافي متسجل من إيصال الميزان
  ready = true;
}
try { setImmediate(() => { try { ensure(); } catch (e) { console.error('weighmatch ensure', e.message); } }); } catch (e) { console.error('weighmatch boot ' + (e && e.message)); }

// النقلة بحقولها المحسوبة (العميل والأسماء قادمة من العرض لا من جدول النقلات)
function opRow(code) {
  const key = String(code || '').trim().toUpperCase();
  try { const c = K.computeAll(); const o = c.maps.ops.get(key); if (o) return hydrate(o); } catch (e) { console.error('weigh opRow compute fallback ' + key + ': ' + (e && e.message)); }
  const raw = D.db.prepare('SELECT * FROM operations WHERE code=?' + D.noTest('operations')).get(key);
  if (raw) hydrate(raw);
  return raw;
}
// إن لم تكن النقلة داخلة في الحسبة المجمّعة، نكمل حقولها الأساسية من العرض والأطراف
function hydrate(o) {
  try {
    if (!o.client) { const f = offerRow(o.offer); if (f) { o.client = f.client || ''; o.cargo = o.cargo || f.cargo || ''; o.from_place = o.from_place || f.from_place || ''; o.to_place = o.to_place || f.to_place || ''; } }
    if (o.client && !o.client_name) { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(String(o.client)); o.client_name = (p && p.name) || ''; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (o.driver && !o.driver_name) { const d = D.db.prepare('SELECT name FROM drivers WHERE code=?').get(String(o.driver)); o.driver_name = (d && d.name) || ''; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (o.truck && !o.plate) { const t = D.db.prepare('SELECT head_plate FROM trucks WHERE code=?').get(String(o.truck)); o.plate = (t && t.head_plate) || ''; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  } catch (e) { console.error('weigh hydrate ' + String(o && o.code) + ': ' + (e && e.message)); }
  return o;
}
const tkRow = (code) => D.db.prepare('SELECT * FROM weigh_tickets WHERE operation=?').get(String(code || '').trim().toUpperCase());
// 2026-12-15 (main): حتت الوزن تدخل مجموع الصافي وقت الحفظ — فشل القراءة يوقف الحفظ، لا يصفّر الوزن.
const partsOf = (code, side) => {
  try { return D.db.prepare('SELECT * FROM weigh_parts WHERE operation=? AND side=? ORDER BY seq, id').all(String(code), side); }
  catch (e) { throw Object.assign(new Error('تعذّرت قراءة أجزاء الوزن للنقلة ' + String(code) + ': ' + String((e && e.message) || e)), { status: 500 }); }
};
const sumNet = (code, side) => r2(partsOf(code, side).reduce((a, x) => a + Number(x.net || 0), 0));
const sumUnits = (code, side) => { const p = partsOf(code, side).filter(x => x.units != null && String(x.units) !== ''); return p.length ? p.reduce((a, x) => a + Number(x.units || 0), 0) : null; };
const verifyRow = (code) => {
  try { return D.db.prepare('SELECT * FROM weigh_verify WHERE operation=? ORDER BY id DESC LIMIT 1').get(String(code)) || null; }
  catch (e) { throw Object.assign(new Error('تعذّرت قراءة سجل التحقق للنقلة ' + String(code) + ': ' + String((e && e.message) || e)), { status: 500 }); }
};
const offerRow = (code) => (code ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(code)) : null);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
const driverCodeOf = (u) => {   // نفس قاعدة driver.js: حساب السواق طرفه = كود السواق، وحساب البوابة بيتربط عن طريق drivers.user_id
  if (!u) return null;
  if (u.role === 'driver') return String(u.party || '') || null;
  if (u.role !== 'portal') return null;
  try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : null; } catch (e) { console.error('weigh driverCodeOf ' + String(u && u.id) + ': ' + (e && e.message)); return null; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
};
const isOwner = (u) => { try { return require('./itperms').isOwner(u); } catch (e) { return false; } };
const isDriverOf = (u, o) => !!u && u.role === 'driver' && String(driverCodeOf(u) || '') === String(o.driver || '');
const isClientOf = (u, o) => { if (!u || u.role !== PT.ROLE) return false; const p = D.db.prepare('SELECT * FROM parties WHERE code=?').get(String(u.party || '')); return !!p && PT.kindOf(p) === 'client' && !!u.party && clientOf(o) === String(u.party); };   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
const isStaff = (u) => !!u && ((M.entities.operations.read || []).includes(u.role) || isOwner(u));
// نفس قاعدة التطبيق في اعتماد مراجعة الكميات (server.js: qtyBoss = SC.canApprove || SC.moneyBoss) + الإدارة العليا والمالك
const canOpsDecide = (u, o) => { if (!u) return false; try { if (isOwner(u) || SC.top(u) || SC.moneyBoss(u)) return true; return !!o && !!SC.canApprove(u, 'operations', o); } catch (e) { return false; } };
// كود العميل: من النقلة، وإلا من العرض (عمود client غير موجود في جدول operations)
const clientOf = (o) => String((o && o.client) || ((offerRow(o && o.offer) || {}).client) || '');
const seesOps = (u) => !!u && (OPS_ROLES.includes(u.role) || isOwner(u) || (() => { try { return !!SC.top(u); } catch (e) { return false; } })());
// مفتاح البوابة: مدير التشغيل أو الحسابات أو الإدارة أو المالك — كل تغيير يُسجل في سجل التدقيق باسم من ومتى
const canGate = (u) => { if (!u) return false; try { return isOwner(u) || SC.top(u) || SC.moneyBoss(u) || u.role === 'admin' || (OPS_ROLES.includes(u.role) && !!SC.canApprove(u, 'operations', null)); } catch (e) { return false; } };

// 2026-12-15 18:02 (main، قرار محمد ١٢:٤٠): السماحية بتتحدد قبل بداية الطلب وبتتثبت على النقلة أول ما تبدأ.
// بعد التثبيت، تعديل العرض لا يغيّر النقلة. الدالة idempotent: أول نداء فقط يكتب.
function freezeTol(code, by, opts) {
  ensure();
  const key = String(code || '').toUpperCase();
  // 2026-12-15 18:20 (main): التثبيت بيتنفذ جوّه معاملة إنشاء النقلة، فمفيش BEGIN متداخل
  const inTx = !!(opts && opts.inTx);
  try {
    // 2026-12-15 18:12 (main): ذرّي — الشرط في الـUPDATE نفسه، فطلبين متوازيين ما يكتبوش القيمة مرتين.
    //     by = من بدأ/أنشأ النقلة. ومن اعتمد قيمة السماحية يُسجَّل من العرض (العميل صاحب الطلب).
    const row = D.db.prepare('SELECT code, offer, weigh_tol, weigh_tol_frozen_at FROM operations WHERE code=?').get(key);
    if (!row || row.weigh_tol_frozen_at) return null;
    const of_ = offerRow(row.offer);
    const t = nn(row.weigh_tol), t2 = nn(of_ && of_.weigh_tol);
    const val = t != null && t > 0 ? t : (t2 != null && t2 > 0 ? t2 : 0);
    //     2026-12-15 (main، مراجعة): العميل ليس من كتب الرقم — نسجّل من كتب قيمة العرض فعلًا،
    // ومفيش عمود بيقول «العميل اعتمد» من غير صف موافقة حقيقي.
    const approvedBy = String((of_ && (of_.updated_by || of_.created_by)) || '') || null;
    const at = D.now();
    let changed = 0;
    const apply = () => {
      const r = D.db.prepare('UPDATE operations SET weigh_tol=?, weigh_tol_frozen_at=?, weigh_tol_frozen_by=?, weigh_tol_started_by=? WHERE code=? AND weigh_tol_frozen_at IS NULL').run(val, at, approvedBy, String(by || 'system'), key);
      changed = (r && r.changes) || 0;
      // 2026-12-15 18:20 (main): فشل التدقيق ما بيتبلعش — التثبيت كله يفشل ويتعمل rollback
      if (changed) D.audit(String(by || 'system'), 'weigh_tol_frozen', 'operations', key, { tol: val, offer: row.offer || null, written_by: approvedBy });
    };
    if (inTx) apply(); else D.tx(apply);
    return changed ? { tol: val, at: at, approved_by: approvedBy, started_by: String(by || 'system') } : null;
  } catch (e) { throw Object.assign(new Error('تعذّر إثبات سماحية النقلة ' + key + ': ' + (e && e.message ? e.message : e)), { status: 500 }); }
}

// نسبة السماح الفعلية للنقلة: من التثبيت، وإلا من العرض، وإلا صفر (لا افتراضي)
function tolOf(o) {
  // 2026-12-15 18:12 (main): مصدر واحد للسماحية = القيمة المثبتة على النقلة. التذكرة والبوابة بيقروا من هنا.
  // لو النقلة متثبتة، الرقم المثبت هو المرجع حتى لو صفر، ومفيش رجوع للعرض أبدًا.
  if (o && o.weigh_tol_frozen_at) { const tf = nn(o.weigh_tol); return tf != null ? tf : 0; }
  const t = nn(o && o.weigh_tol); if (t != null && t > 0) return t;
  const of_ = offerRow(o && o.offer); const t2 = nn(of_ && of_.weigh_tol);
  return t2 != null && t2 > 0 ? t2 : 0;
}
const BASIS = ['وزن', 'وحدات', 'الاتنين'];
function basisOf(o) { const b = o && o.weigh_basis ? String(o.weigh_basis) : ''; return BASIS.includes(b) ? b : 'الاتنين'; }
function diffOf(o) {
  const load = nn(o && o.load_weight), unload = nn(o && o.unload_weight);
  const lu = nn(o && o.load_units), uu = nn(o && o.unload_units);
  const tol = tolOf(o);
  const basis = basisOf(o);
  const diff = load != null && unload != null ? r2(load - unload) : null;
  const allowed = load != null ? r2(load * tol) : null;
  const outW = diff != null && allowed != null ? Math.abs(diff) > allowed + 1e-9 : null;
  const udiff = lu != null && uu != null ? r2(lu - uu) : null;
  const uallowed = lu != null ? r2(lu * tol) : null;
  const outU = udiff != null && uallowed != null ? Math.abs(udiff) > uallowed + 1e-9 : null;
  // أساس المطابقة: وزن / وحدات / الاتنين — لو الاتنين، أي فرق خارج السماح بيوقف التذكرة
  const use = [];
  if (basis !== 'وحدات') use.push(outW);
  if (basis === 'وحدات' || basis === 'الاتنين') use.push(outU);
  const out = use.some(x => x === true) ? true : (use.length && use.every(x => x === false) ? false : null);
  return { load, unload, tol, diff, allowed, out, lu, uu, udiff, uallowed, outW, outU, basis };
}
const unitsNote = (d) => (d.udiff != null) ? ` الوحدات: تحميل ${d.lu}، تفريغ ${d.uu}، الفرق ${d.udiff} (السماح ${d.uallowed}).` : '';
const label = (o) => (o.weigh_state || '');

function ticket(code) {
  const t = tkRow(code);
  if (t) return t;
  const o = opRow(code); if (!o) return null;
  return { operation: o.code, offer: o.offer || null, client: o.client || null, driver: o.driver || null, tol: tolOf(o), load_weight: nn(o.load_weight), unload_weight: nn(o.unload_weight), state: o.weigh_state || '', requested_at: o.weigh_requested_at || null };
}
function attachInfo(id) { if (!id) return null; const a = D.db.prepare('SELECT id,name,mime,size,created_at FROM attachments WHERE id=?').get(+id); return a || null; }

function view(u, o) {
  const d = diffOf(o); const t = ticket(o.code) || {};
  const isD = isDriverOf(u, o), isC = isClientOf(u, o), st = isStaff(u), own = isOwner(u);
  const state = o.weigh_state || '';
  return {
    code: o.code, offer: o.offer || null, status: o.status || '', date: o.start_date || null,
    from_place: o.from_place || '', to_place: o.to_place || '', cargo: o.cargo || '',
    plate: o.plate || '', driver_name: o.driver_name || '', client_name: o.client_name || '',
    tol: d.tol, tol_pct: pctOf(d.tol), load_weight: d.load, unload_weight: d.unload, diff: d.diff, allowed: d.allowed, out_of_tolerance: d.out,
    load_units: d.lu, unload_units: d.uu, units_diff: d.udiff, units_allowed: d.uallowed, units_out: d.outU, weight_out: d.outW, basis: d.basis, bases: BASIS,
    state, state_label: state || 'لم تبدأ',
    requested_at: o.weigh_requested_at || null, auto_at: o.weigh_auto_at || null,
    load_photo: attachInfo(t.load_photo), unload_photo: attachInfo(t.unload_photo),
    load_at: t.load_at || null, unload_at: t.unload_at || null,
    load_parts: partsOf(o.code, 'load').map(x => ({ id: x.id, mode: x.mode || 'gross', gross: x.gross, tare: x.tare, net: x.net, units: x.units == null ? null : Number(x.units), at: x.at, by: x.by, photo: attachInfo(x.photo) })),
    unload_parts: partsOf(o.code, 'unload').map(x => ({ id: x.id, mode: x.mode || 'gross', gross: x.gross, tare: x.tare, net: x.net, units: x.units == null ? null : Number(x.units), at: x.at, by: x.by, photo: attachInfo(x.photo) })),
    client: { decision: o.weigh_client || null, at: o.weigh_client_at || null, by: o.weigh_client_by || null, note: o.weigh_client_note || null },
    ops: { decision: o.weigh_ops || null, at: o.weigh_ops_at || null, by: o.weigh_ops_by || null, note: o.weigh_ops_note || null },
    skip: { reason: (o.weigh_skip && String(o.weigh_skip) !== '0') ? o.weigh_skip : null, at: o.weigh_skip_at || null, by: o.weigh_skip_by || null },
    on: { value: o.weigh_on == null ? null : !!o.weigh_on, at: o.weigh_on_at || null, by: o.weigh_on_by || null, note: o.weigh_on_note || null, default_on: (() => { try { return D.getSettings().weigh_gate === true; } catch (e) { return false; } })() },
    verify: (() => { const v = verifyRow(o.code) || {}; return { open: !!(o.weigh_verify_open), status: v.status || null, note: v.note || null, at: v.at || null, by: v.by || null, decision: v.decision || null, decision_note: v.decision_note || null, decided_by: v.decided_by || null, decided_at: v.decided_at || null }; })(),
    role: isD ? 'driver' : isC ? 'client' : own ? 'owner' : st ? 'ops' : 'viewer',
    can: {
      save: (isD || st) && !['مقفلة مالياً', 'ملغاة'].includes(o.status) && !(d.load != null && d.unload != null && [W.OK, W.OPS_OK].includes(state)),
      gate: canGate(u) && !['مقفلة مالياً', 'ملغاة'].includes(o.status),
      basis: canGate(u) && !['مقفلة مالياً', 'ملغاة'].includes(o.status),
      request: isD && !['مقفلة مالياً', 'ملغاة'].includes(o.status),
      client_decide: isC && [W.WAIT_CLIENT, W.AUTO].includes(state),
      ops_decide: canOpsDecide(u, o) && [W.WAIT_CLIENT, W.WAIT_OPS, W.CLIENT_REJ, W.OPS_REJ, W.AUTO].includes(state),
      skip: (st || canOpsDecide(u, o)) && !['مقفلة مالياً', 'ملغاة'].includes(o.status),
      verify: isC && !['مقفلة مالياً', 'ملغاة'].includes(o.status) && !o.weigh_verify_open,
      verify_decide: canOpsDecide(u, o) && !!o.weigh_verify_open,
    },
  };
}

function setState(o, patch, userLabel, action, detail) {
  const full = Object.assign({ weigh_state: undefined }, patch);
  D.tx(() => {
    D.update('operations', o.code, full, userLabel);
    D.audit(userLabel, action, 'operations', o.code, detail || {});
  });
}

// ============================ الـ API ============================
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'weigh') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  const me = who(u);

  // من أنا؟ (الصفحة المستقلة تستخدمها حتى تفتح الشاشة الصحيحة)
  if (p[1] === 'whoami' && method === 'GET') {
    return send(res, 200, { name: u.name || u.username || '', username: u.username || '', role: u.role || '', role_name: (M.ROLES || {})[u.role] || u.role || '',
      driver: u.role === 'driver', client: u.role === PT.ROLE, staff: isStaff(u), owner: isOwner(u), ops: seesOps(u), gate: canGate(u) }), true;
  }

  // تفعيل أو إلغاء مطابقة الميزان لنقلة واحدة — بسبب مسجل باسم مين وامتى
  if (p[1] === 'trip-on' && method === 'POST') {
    if (!canGate(u)) throw forbid('تفعيل أو إلغاء مطابقة الميزان لمدير التشغيل أو الحسابات أو الإدارة');
    const b = await readBody(req, 20000); const o = opRow(String(b.code || '')); if (!o) throw nf('النقلة غير موجودة');
    if (['مقفلة مالياً', 'ملغاة'].includes(o.status)) throw bad('النقلة مقفلة أو ملغاة — مينفعش تغيّر المطابقة');
    const on = b.on === true, note = String(b.note || '').trim().slice(0, 300);
    if (on && !note) throw bad('اكتب سبب تفعيل المطابقة على هذه النقلة (يُسجل في سجل التدقيق)');
    const now2 = new Date().toISOString();
    D.db.prepare('UPDATE operations SET weigh_on=?, weigh_on_at=?, weigh_on_by=?, weigh_on_note=? WHERE code=?').run(on ? 1 : 0, now2, u.username || '', note || null, o.code);
    D.audit(u.username, on ? 'weigh_trip_on' : 'weigh_trip_off', 'operations', o.code, { on, note });
    D.bump && D.bump();
    return send(res, 200, { ok: true, on, at: now2, by: u.username || '', note: note || null }), true;
  }

  // مفتاح مطابقة الميزان (الافتراضي العام): قراءة للكل، وفتح/قفل لمن له صلاحية — وكل تغيير يُسجل في سجل التدقيق
  if (p[1] === 'gate' && method === 'GET') {
    let on = false; try { on = D.getSettings().weigh_gate === true; } catch (e) { console.error('weigh gate read: ' + (e && e.message)); }
    let history = [];
    try { history = D.db.prepare("SELECT at,user,action,detail FROM audit WHERE action IN ('weigh_gate_on','weigh_gate_off') ORDER BY id DESC LIMIT 6").all().map(r => ({ at: r.at, user: r.user, on: /_on$/.test(String(r.action)), note: (() => { try { return JSON.parse(r.detail || '{}').note || ''; } catch (e) { return ''; } })() })); } catch (e) { console.error('weigh gate history: ' + (e && e.message)); }
    return send(res, 200, { on, can: canGate(u), history }), true;
  }
  if (p[1] === 'gate' && method === 'POST') {
    if (!canGate(u)) throw forbid('فتح أو قفل مطابقة الميزان لمدير التشغيل أو الحسابات أو الإدارة');
    const gb = (await readBody(req, 20000)) || {};
    const on = gb.on === true; const note = String(gb.note || '').slice(0, 300);
    D.setSetting('weigh_gate', on);
    D.audit(u.username, on ? 'weigh_gate_on' : 'weigh_gate_off', 'settings', 'weigh_gate', { on, note });
    return send(res, 200, { ok: true, on }), true;
  }

  // صورة تذكرة الميزان
  if (p[1] === 'photo' && method === 'GET' && p[2]) {
    const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(+p[2]);
    if (!a || a.entity !== 'operations' || [KIND_LOAD, KIND_UNLOAD].indexOf(a.kind) < 0) throw nf('الصورة غير موجودة');
    const o = opRow(a.ref_code); if (!o) throw nf('النقلة غير موجودة');
    if (!(isDriverOf(u, o) || isClientOf(u, o) || isStaff(u))) throw forbid('ليس من حقك رؤية هذه الصورة');
    require('./extras').sendStored(res, new URL('http://x' + String(req.url || '')), a.stored, a.name || 'weigh.jpg', nf);
    return true;
  }

  // قايمة النقلات (لكل دور قايمته)
  if (p[1] === 'list' && method === 'GET') {
    const c = K.computeAll(); const rows = [];
    const all = c.R.operations || [];
    for (const o of all) {
      if (['ملغاة'].includes(o.status)) continue;
      const mine = u.role === 'driver' ? String(o.driver || '') === String(driverCodeOf(u) || '')
        : u.role === PT.ROLE ? (!!u.party && clientOf(o) === String(u.party))
        : isStaff(u);
      if (!mine) continue;
      const state = o.weigh_state || '';
      const d = diffOf(o);
      if (u.role === 'driver') { if (!K.ACTIVE.has(o.status) && o.status !== 'تم التسليم') continue; }
      else if (u.role === PT.ROLE) { if (!state && !['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'].includes(o.status)) continue; }
      rows.push({ code: o.code, date: o.start_date || null, status: o.status || '', route: [o.from_place, o.to_place].filter(Boolean).join(' ← '),
        cargo: o.cargo || '', plate: o.plate || '', client_name: o.client_name || '', driver_name: o.driver_name || '',
        state, state_label: state || 'لم تبدأ', load_weight: d.load, unload_weight: d.unload, diff: d.diff, allowed: d.allowed,
        load_units: d.lu, unload_units: d.uu, units_diff: d.udiff, basis: d.basis,
        tol_pct: pctOf(d.tol), out_of_tolerance: d.out, requested_at: o.weigh_requested_at || null, client_decision: o.weigh_client || null, ops_decision: o.weigh_ops || null });
    }
    rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.code).localeCompare(String(a.code)));
    const q = String((new URL('http://x' + String(req.url || ''))).searchParams.get('only') || '');
    const out = q === 'diff' ? rows.filter(r => r.diff != null && r.diff !== 0) : q === 'open' ? rows.filter(r => GATE.has(r.state)) : rows;
    return send(res, 200, { role: u.role, rows: out.slice(0, 300), count: out.length,
      summary: { total: rows.length, open: rows.filter(r => GATE.has(r.state)).length, out_of_tolerance: rows.filter(r => r.out_of_tolerance === true).length, auto: rows.filter(r => r.state === W.AUTO).length } }), true;
  }

  // تفاصيل تذكرة نقلة
  if (p[1] === 'trip' && method === 'GET') {
    const code = String((new URL('http://x' + String(req.url || ''))).searchParams.get('code') || '');
    const o = opRow(code); if (!o) throw nf('النقلة غير موجودة');
    if (!(isDriverOf(u, o) || isClientOf(u, o) || isStaff(u))) throw forbid('هذه النقلة ليست من حقك');
    return send(res, 200, { ticket: view(u, o) }), true;
  }

  // السواق: تسجيل وزن جانب واحد + صورته
  if (p[1] === 'save' && method === 'POST') {
    const b = await readBody(req, 12e6); const o = opRow(b.code); if (!o) throw nf('النقلة غير موجودة');
    if (!(isDriverOf(u, o) || isStaff(u))) throw forbid('تسجيل الكميات للسواق أو المكتب بس');
    if (['مقفلة مالياً', 'ملغاة'].includes(o.status)) throw bad('النقلة مقفلة — مينفعش تتعدل الكميات. كلم التشغيل.');
    if ([W.OK, W.OPS_OK, W.AUTO].includes(o.weigh_state || '')) throw bad('التذكرة تأكدت بالفعل — والتعديل من التشغيل');   // 2026-12-09 (W3): الإضافة زي المسح، مقفولة بعد التأكيد
    const side = b.side === 'unload' ? 'unload' : b.side === 'load' ? 'load' : null; if (!side) throw bad('حدد جانب الوزن (تحميل أو تفريغ)');
    // الوزن قائم وفارغ والصافي = قائم − فارغ (قرار محمد ٩ ديسمبر ٢٠٢٦)
    // طريقتين: (أ) قائم + فارغ → صافي محسوب، (ب) صافي متسجل من إيصال الميزان لوحده
    const gross = nn(b.gross), tare = nn(b.tare), netOnly = nn(b.net);
    // عدد الوحدات مع كل حتة وزن (اختياري) — التسليم قد يكون بالوحدة لا بالوزن (قرار محمد ٩ ديسمبر ٢٠٢٦)
    const unitsIn = (b.units == null || String(b.units).trim() === '') ? null : Math.round(Number(b.units));
    if (unitsIn != null && (!(unitsIn >= 0) || unitsIn > 100000)) throw bad('عدد الوحدات غير صحيح');
    let v, mode;
    if (gross != null || tare != null) {
      if (gross == null) throw bad('اكتب الوزن القائم (العربية محمّلة على الميزان)');
      if (tare == null) throw bad('اكتب الوزن الفارغ (العربية فاضية على الميزان)');
      if (!(gross > 0 && gross <= 500)) throw bad('الوزن القائم غير صحيح');
      if (!(tare >= 0 && tare < gross)) throw bad('الوزن الفارغ لازم يكون أقل من القائم');
      v = r2(gross - tare); mode = 'gross';
    } else if (netOnly != null) {
      v = r2(netOnly); mode = 'net';
    } else {
      throw bad('سجّل إما قائم وفارغ، أو الصافي لوحده');
    }
    if (!(v > 0 && v <= 500)) throw bad('صافي الوزن غير صحيح');
    // DEF-OPS-02 (٣١ ديسمبر ٢٠٢٦، أمر main): سقف حمولة العربية بيتفرض على مسار الميزان نفسه —
    // كان بيتفرض على التسعير (pricing.js) ومسار النقلة بس، فتذكرة ميزان بـ٣٣ طن على عربية حمولتها ٢٨ كانت بتتسجل.
    { const _cap = payloadOf(o.truck);
      if (_cap != null && v > _cap + 1e-9) throw bad('الوزن الصافي ' + v + ' طن أكبر من حمولة العربية المسموحة ' + _cap + ' طن (' + (o.truck || 'بدون عربية') + '). عدّل الوزن أو غيّر العربية.');
    }
    if (!b.name || !b.data) throw bad('صورة الميزان إجبارية مع كل وزن');
    const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp']);
    const kind = side === 'load' ? KIND_LOAD : KIND_UNLOAD;
    const t = tkRow(o.code) || {};
    let attId = null, partId = null, sum = null, usum = null;
    D.tx(() => {
      attId = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run('operations', o.code, kind, f.name, f.mime, f.size, f.stored, 'تذكرة ميزان — وزن ' + (side === 'load' ? 'تحميل' : 'تفريغ'), D.now(), u.username).lastInsertRowid);
      const seq = partsOf(o.code, side).length + 1;
      partId = Number(D.db.prepare('INSERT INTO weigh_parts(operation,side,seq,gross,tare,net,photo,at,by,created_at,mode,units) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(o.code, side, seq, mode === 'gross' ? gross : null, mode === 'gross' ? tare : null, v, attId, D.now(), me, D.now(), mode, unitsIn).lastInsertRowid);
      sum = sumNet(o.code, side);   // صافي الجانب = مجموع الحتت
      usum = sumUnits(o.code, side);   //       usum = sumUnits(o.code, side);   // وحدات الجانب = مجموع وحدات الحتت (null لو لا وحدات مسجلة)
      D.update('operations', o.code, side === 'load' ? { load_weight: sum, load_units: usum } : { unload_weight: sum, unload_units: usum }, me);
      const stamp = D.now();
      if (t && t.id) D.db.prepare(`UPDATE weigh_tickets SET ${side}_weight=?, ${side}_photo=?, ${side}_at=?, ${side}_by=?, tol=?, updated_at=? WHERE id=?`).run(sum, attId, stamp, me, tolOf(o), stamp, t.id);
      else D.db.prepare('INSERT INTO weigh_tickets(operation,offer,client,driver,tol,load_weight,unload_weight,load_photo,unload_photo,load_at,unload_at,load_by,unload_by,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(o.code, o.offer || null, o.client || null, o.driver || null, tolOf(o), side === 'load' ? sum : null, side === 'unload' ? sum : null,
          side === 'load' ? attId : null, side === 'unload' ? attId : null, side === 'load' ? stamp : null, side === 'unload' ? stamp : null,
          side === 'load' ? me : null, side === 'unload' ? me : null, o.weigh_state || '', stamp, stamp);
      D.audit(me, 'weigh_part_add', 'operations', o.code, { side, part: partId, mode, gross, tare, net: v, units: unitsIn, sum, units_sum: usum, photo: f.name });
    });
    // تغيير كمية بعد قرار سابق بيرجّع التذكرة للبداية (لازم يتطلب تأكيد وموافقة من جديد)
    const st = o.weigh_state || '';
    if ([W.WAIT_CLIENT, W.CLIENT_REJ, W.WAIT_OPS, W.OPS_REJ, W.OK, W.OPS_OK, W.AUTO].includes(st)) {
      setState(o, { weigh_state: '', weigh_requested_at: null, weigh_client: null, weigh_client_at: null, weigh_client_by: null, weigh_client_note: null, weigh_ops: null, weigh_ops_at: null, weigh_ops_by: null, weigh_ops_note: null, weigh_auto_at: null }, me, 'weigh_reset_after_edit', { from: st, side, part: partId, net: v, sum });
    }
    const fresh = opRow(o.code);
    return send(res, 200, { ok: true, ticket: view(u, fresh) }), true;
  }

  // العميل: اطلب تحقق من الوزن (بيروح للتشغيل كطلب مفتوح وبيمنع القفل والفاتورة)
  if (p[1] === 'verify' && method === 'POST') {
    const b = await readBody(req); const o = opRow(b.code); if (!o) throw nf('النقلة غير موجودة');
    if (!isClientOf(u, o)) throw forbid('طلب تحقق الوزن من حساب العميل صاحب النقلة بس');
    if (['مقفلة مالياً', 'ملغاة'].includes(o.status)) throw bad('النقلة مقفلة');
    if (o.weigh_verify_open) throw bad('يوجد طلب تحقق مفتوح على هذه النقلة بالفعل');
    const note = String(b.note || '').trim().slice(0, 300);
    D.tx(() => {
      D.db.prepare('INSERT INTO weigh_verify(operation,note,status,by,at) VALUES(?,?,?,?,?)').run(o.code, note, 'مفتوح', me, D.now());
      D.update('operations', o.code, { weigh_verify_open: 1 }, me);
      D.audit(me, 'weigh_verify_request', 'operations', o.code, { note });
    });
    return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
  }

  // التشغيل: قرار على طلب التحقق (إعادة وزن أو تأكيد الوزن المسجل)
  if (p[1] === 'verify-decide' && method === 'POST') {
    const b = await readBody(req); const o = opRow(b.code); if (!o) throw nf('النقلة غير موجودة');
    if (!canOpsDecide(u, o)) throw forbid('قرار تحقق الوزن للتشغيل أو الإدارة');
    if (!o.weigh_verify_open) throw bad('لا طلب تحقق مفتوح');
    const decision = b.decision === 'reweigh' ? 'إعادة وزن' : b.decision === 'confirm' ? 'تأكيد الوزن المسجل' : null;
    if (!decision) throw bad('حدد القرار: إعادة وزن أو تأكيد الوزن المسجل');
    const note = String(b.note || '').trim().slice(0, 300);
    if (decision === 'تأكيد الوزن المسجل' && note.length < 5) throw bad('سبب تأكيد الوزن إجباري (٥ أحرف على الأقل)');
    D.tx(() => {
      D.db.prepare("UPDATE weigh_verify SET status='مغلق', decision=?, decision_note=?, decided_by=?, decided_at=? WHERE operation=? AND status='مفتوح'").run(decision, note, me, D.now(), o.code);
      D.update('operations', o.code, { weigh_verify_open: 0 }, me);
      D.audit(me, 'weigh_verify_decide', 'operations', o.code, { decision, note });
    });
    return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
  }

  //   المكتب/التشغيل: النقلة لا تحتاج ميزانًا (بسبب مسجل) أو إلغاء الاستثناء
  if (p[1] === 'skip' && method === 'POST') {
    const b = await readBody(req); const o = opRow(b.code); if (!o) throw nf('النقلة غير موجودة');
    if (!(isStaff(u) || canOpsDecide(u, o))) throw forbid('تعليم «غير محتاجة ميزان» من المكتب أو التشغيل');
    if (['مقفلة مالياً', 'ملغاة'].includes(o.status)) throw bad('النقلة مقفلة — لا يمكن تعديلها');
    if (b.clear === true) {
      D.tx(() => {
        D.update('operations', o.code, { weigh_skip: null, weigh_skip_at: null, weigh_skip_by: null }, me);
        D.audit(me, 'weigh_skip_clear', 'operations', o.code, { was: o.weigh_skip || '' });
      });
      return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
    }
    const reason = String(b.reason || '').trim();
    if (reason.length < 5) throw bad('سبب الاستثناء إجباري (٥ أحرف على الأقل)');
    D.tx(() => {
      D.update('operations', o.code, { weigh_skip: reason.slice(0, 300), weigh_skip_at: D.now(), weigh_skip_by: me }, me);
      D.audit(me, 'weigh_skip', 'operations', o.code, { reason: reason.slice(0, 300), state: o.weigh_state || '' });
    });
    return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
  }

  // السواق: حذف حتة وزن غلط
  if (p[1] === 'part' && method === 'DELETE' && p[2]) {
    const part = D.db.prepare('SELECT * FROM weigh_parts WHERE id=?').get(Number(p[2]));
    if (!part) throw nf('الوزن غير موجود');
    const o = opRow(part.operation); if (!o) throw nf('النقلة غير موجودة');
    if (!(isDriverOf(u, o) || isStaff(u))) throw forbid('تعديل الأوزان للسواق أو المكتب بس');
    if (['مقفلة مالياً', 'ملغاة'].includes(o.status)) throw bad('النقلة مقفلة — مينفعش تتعدل الأوزان');
    if ([W.OK, W.OPS_OK, W.AUTO].includes(o.weigh_state || '')) throw bad('التذكرة تأكدت بالفعل — والتعديل من التشغيل');
    const side = part.side;
    D.tx(() => {
      D.db.prepare('DELETE FROM weigh_parts WHERE id=?').run(part.id);
      const left = partsOf(o.code, side);
      const sum = left.length ? sumNet(o.code, side) : null;
      const usum = left.length ? sumUnits(o.code, side) : null;
      D.update('operations', o.code, side === 'load' ? { load_weight: sum, load_units: usum } : { unload_weight: sum, unload_units: usum }, me);
      const last = left[left.length - 1];
      const t = tkRow(o.code);
      if (t && t.id) D.db.prepare(`UPDATE weigh_tickets SET ${side}_weight=?, ${side}_photo=?, ${side}_at=?, updated_at=? WHERE id=?`).run(sum, last ? last.photo : null, last ? last.at : null, D.now(), t.id);
      D.audit(me, 'weigh_part_del', 'operations', o.code, { side, part: part.id, net: part.net, sum });
    });
    return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
  }

  // أساس المطابقة لكل نقلة: وزن / وحدات / الاتنين (قرار محمد ٩ ديسمبر ٢٠٢٦)
  if (p[1] === 'basis' && method === 'POST') {
    const b = await readBody(req); const o = opRow(b.code); if (!o) throw nf('النقلة غير موجودة');
    if (!canGate(u)) throw forbid('تغيير أساس المطابقة للإدارة أو التشغيل بس');
    if (['مقفلة مالياً', 'ملغاة'].includes(o.status)) throw bad('النقلة مقفلة — مينفعش يتغير أساس المطابقة');
    const v = BASIS.includes(String(b.basis)) ? String(b.basis) : null;
    if (!v) throw bad('أساس المطابقة لازم يكون: وزن أو وحدات أو الاتنين');
    const from = basisOf(o);
    D.tx(() => { D.update('operations', o.code, { weigh_basis: v }, me); D.audit(me, 'weigh_basis', 'operations', o.code, { from, to: v }); });
    return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
  }

  // السواق: اطلب تأكيد العميل
  if (p[1] === 'request' && method === 'POST') {
    const b = await readBody(req); const o = opRow(b.code); if (!o) throw nf('النقلة غير موجودة');
    if (!isDriverOf(u, o)) throw forbid('طلب التأكيد من تطبيق السائق بس');
    const t = tkRow(o.code); const d = diffOf(o);
    if (d.load == null || d.unload == null) throw bad('سجّل وزن التحميل ووزن التفريغ الأول');
    if (!partsOf(o.code, 'load').length || !partsOf(o.code, 'unload').length) throw bad('سجّل وزن التحميل ووزن التفريغ الأول');
    if (o.status === 'مقفلة مالياً') throw bad('النقلة مقفلة مالياً — التأكيد اتقفل');
    const st = o.weigh_state || '';
    if ([W.OK, W.OPS_OK, W.AUTO].includes(st)) throw bad('التذكرة تأكدت بالفعل (' + st + ')');
    setState(o, { weigh_state: W.WAIT_CLIENT, weigh_requested_at: D.now(), weigh_tol: tolOf(o) }, me, 'weigh_request', { load: d.load, unload: d.unload, diff: d.diff, allowed: d.allowed, out: d.out });
    // 2026-12-15 (main، مراجعة): بنحفظ الفرق المعتمد على التذكرة — البوابة بتقارنه بالفرق الحالي
    //     حتى لا تُقفل موافقة على فرق قديم فرقًا جديدًا.
    // 2026-12-15 (main): لو الكتابة فشلت، الفحص في البوابة بيبقى معطّل — فالطلب كله يفشل.
    try { D.db.prepare('UPDATE weigh_tickets SET weight_diff=?, allowed=?, requested_at=? WHERE operation=?').run(d.diff, d.allowed, D.now(), o.code); }
    catch (e) { throw Object.assign(new Error('تعذّر حفظ الفرق المعتمد على التذكرة: ' + String((e && e.message) || e)), { status: 500 }); }
    NT.safe(() => NT.notify(NT.party(o.client), { title: 'تأكيد كمية رحلتك', body: `النقلة ${o.code}: التحميل ${d.load} طن، التفريغ ${d.unload} طن.${unitsNote(d)} أكّد الكميتين على شاشة الرحلتك.`, url: '/weigh/?code=' + o.code, tag: 'weigh-' + o.code + '-confirm' , type: 'trip'}));
    return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
  }

  // العميل: تأكيد أو اعتراض
  if (p[1] === 'client' && method === 'POST') {
    const b = await readBody(req); const o = opRow(b.code); if (!o) throw nf('النقلة غير موجودة');
    if (!isClientOf(u, o)) throw forbid('التأكيد من حساب العميل صاحب النقلة بس');
    const st = o.weigh_state || '';
    if (![W.WAIT_CLIENT, W.AUTO].includes(st)) throw bad('لا تذكرة ميزان تنتظر تأكيدك على هذه النقلة (' + (st || 'لم تبدأ') + ')');
    const ok = b.decision === 'موافق'; const note = String(b.note || '').trim().slice(0, 300);
    const d = diffOf(o);
    const next = ok ? (d.out ? W.WAIT_OPS : W.OK) : W.CLIENT_REJ;
    setState(o, { weigh_state: next, weigh_client: ok ? 'موافق' : 'مرفوض', weigh_client_at: D.now(), weigh_client_by: me, weigh_client_note: note || null }, me, 'weigh_client_' + (ok ? 'ok' : 'reject'), { diff: d.diff, allowed: d.allowed, out: d.out, note: note || undefined });
    NT.safe(() => NT.notify(NT.staffExact(['operations', 'accountant', 'admin']), { title: ok ? (d.out ? 'العميل أكّد الكميات — الفرق محتاج موافقة التشغيل' : 'العميل أكّد كمية الرحلة') : 'العميل اعترض على كمية الرحلة', body: `النقلة ${o.code}: التحميل ${d.load} طن، التفريغ ${d.unload} طن، الفرق ${d.diff} طن (السماح ${d.allowed} طن).${unitsNote(d)}`, url: '/weigh/?code=' + o.code, tag: 'weigh-' + o.code + '-ops' , type: 'trip'}));
    return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
  }

  // التشغيل: قرار بسبب مكتوب (إجباري)
  if (p[1] === 'ops' && method === 'POST') {
    const b = await readBody(req); const o = opRow(b.code); if (!o) throw nf('النقلة غير موجودة');
    if (!canOpsDecide(u, o)) throw forbid('قرار مطابقة الكميات لمدير التشغيل أو الحسابات أو الإدارة');
    const reason = String(b.reason || '').trim();
    if (reason.length < 5) throw bad('اكتب سبب القرار (٥ أحرف على الأقل)');
    const ok = b.decision === 'موافق'; const st = o.weigh_state || '';
    if (![W.WAIT_CLIENT, W.WAIT_OPS, W.CLIENT_REJ, W.OPS_REJ, W.AUTO].includes(st)) throw bad('لا قرار مطلوب على هذه التذكرة (' + (st || 'لم تبدأ') + ')');
    const d = diffOf(o);
    setState(o, { weigh_state: ok ? W.OPS_OK : W.OPS_REJ, weigh_ops: ok ? 'موافق' : 'مرفوض', weigh_ops_at: D.now(), weigh_ops_by: me, weigh_ops_note: reason.slice(0, 300) }, me, 'weigh_ops_' + (ok ? 'ok' : 'reject'), { diff: d.diff, allowed: d.allowed, out: d.out, reason: reason.slice(0, 300) });
    const ids = [].concat(NT.party(o.client), NT.party(o.supplier || ''));
    if (o.driver) { const du = D.db.prepare("SELECT id FROM users WHERE active=1 AND role='driver' AND party=?").all(o.driver).map(r => r.id); ids.push(...du); }
    NT.safe(() => NT.notify(ids, { title: ok ? 'التشغيل وافق على فرق كمية الرحلة' : 'التشغيل رفض فرق كمية الرحلة', body: `النقلة ${o.code}: ${reason.slice(0, 160)}`, url: '/weigh/?code=' + o.code, tag: 'weigh-' + o.code + '-dec' , type: 'trip'}));
    return send(res, 200, { ok: true, ticket: view(u, opRow(o.code)) }), true;
  }

  // 2026-12-19 (قرار محمد عبر main): نسبة السماح بتتحدد وقت إنشاء الطلب وبتتثبت عليه — مفيش تعديل بعد كده من العميل
  if (p[1] === 'tolerance' && method === 'POST') {
    throw forbid('نسبة السماح بتتحدد وقت إنشاء الطلب وبتتثبت عليه من ساعتها، ومابتتغيرش بعد كده. لو محتاج تغييرها كلّم التشغيل بسبب مسجل.');
  }

  throw nf();
}

// ============================ القفل التلقائي بعد ٢٤ ساعة ============================
// يعمل على النقلات التي حالتها «بانتظار تأكيد العميل» فقط، ويتخطى أي نقلة فيها فرق خارج السماح
// (قرار Main: الفرق خارج السماح ما بيتقفلش تلقائي — مستني موافقة التشغيل بسبب).
function autoLock(nowMs) {
  ensure();
  const rows = D.db.prepare("SELECT * FROM operations WHERE weigh_state=? AND weigh_requested_at IS NOT NULL" + D.noTest('operations')).all(W.WAIT_CLIENT);
  const done = [];
  for (const o of rows) {
    const at = Date.parse(o.weigh_requested_at); if (!Number.isFinite(at)) continue;
    const hours = (nowMs - at) / 3600000; if (hours < AUTO_HOURS) continue;
    if (o.weigh_skip) continue;                                               // النقلة معلّمة «مش محتاجة ميزان»
    const d = diffOf(o);
    // 2026-12-15 (main، مراجعة): العميل الساكت ممنوع يعلّق التذكرة للأبد.
    //     بعد المهلة، الفرق الذي خارج السماح يتحول لموافقة التشغيل بدل أن يبقى منتظرًا عميلًا لن يرد.
    if (d.out === true) {
      const stampT = new Date(nowMs).toISOString();
      try {
        D.tx(() => {
          D.update('operations', o.code, { weigh_state: W.WAIT_OPS }, 'النظام (مهلة العميل)');
          D.audit('النظام (مهلة العميل)', 'weigh_client_timeout', 'operations', o.code, { after_hours: Math.round(hours), load: d.load, unload: d.unload, diff: d.diff, allowed: d.allowed, tol: d.tol });
        });
        done.push(o.code);
        NT.safe(() => NT.notify(NT.staffExact(['operations', 'accountant', 'admin']), { title: 'العميل ما ردش — الفرق محتاج قرار التشغيل', body: `النقلة ${o.code}: الفرق ${d.diff} طن بره السماح (${d.allowed} طن) والعميل ما ردش بعد ${Math.round(hours)} ساعة. القرار للتشغيل.`, url: '/weigh/?code=' + o.code, tag: 'weigh-' + o.code + '-noresp' , type: 'trip'}));
      } catch (e) { console.error('weigh client timeout ' + o.code, e && e.message); }
      continue;
    }
    //     ناقص بيانات → لا قفل تلقائي
    if (d.out !== false) continue;
    if (o.status !== 'تم التسليم') continue;                                   // القفل المالي بعد التسليم بس
    // بنود معلّقة تانية (غير مطابقة الكميات) بتمنع القفل برضه
    let other = []; try { other = K.pendingItems(o).filter(x => x.key !== 'weigh'); } catch (e) { other = []; }
    if (other.length) continue;
    const _podN = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND kind=? AND ref_code=?").get(K.POD_KIND, o.code).c;
    if (!_podN) continue;   //     لا إثبات تسليم → لا قفل مالي تلقائي (قرار Main 2026-12-10)
    const stamp = new Date(nowMs).toISOString();
    try {
      D.tx(() => {
        D.update('operations', o.code, { weigh_state: W.AUTO, weigh_auto_at: stamp, status: 'مقفلة مالياً' }, 'النظام (قفل تلقائي)');
        D.audit('النظام (قفل تلقائي)', 'weigh_auto_lock', 'operations', o.code, { after_hours: Math.round(hours), load: d.load, unload: d.unload, diff: d.diff, allowed: d.allowed, tol: d.tol, reason: 'العميل ما ردش على تأكيد الكميات — تعليم: بدون تأكيد العميل' });
      });
      done.push(o.code);
      NT.safe(() => NT.notify([].concat(NT.party(o.client), NT.staffExact(['operations', 'accountant', 'admin'])), { title: 'قفل تلقائي: بدون تأكيد العميل', body: `النقلة ${o.code} اتقفلت بعد ٢٤ ساعة من غير تأكيد العميل. الفرق ${d.diff} طن جوّه السماح (${d.allowed} طن).`, url: '/weigh/?code=' + o.code, tag: 'weigh-' + o.code + '-lock' , type: 'trip'}));
    } catch (e) { console.error('weigh auto lock ' + o.code, e && e.message); }
  }
  return done;
}
/* 2026-12-15 (main): المرحلة اللي ما اتحققتش شروطها بتدخل «واقف ومحتاج قرار»،
   ولو عدّت ٣٠ دقيقة من غير ما حد يبص عليها بيتبعت إشعار للتشغيل مرة واحدة. */
const REVIEW_NOTIFY_MIN = 30;
function notifyStaleReviews(nowMs) {
  ensure();
  const cols = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
  if (!cols.has('stage_review_reason') || !cols.has('stage_review_notified_at')) return [];
  // TEST-FILTER: stale-review alerts are by design; is_test flag unreliable until todo-01M9EMW49WNXHHRFACW52Q8V3B lands
  const rows = D.db.prepare("SELECT code, stage_review_reason, stage_review_at FROM operations WHERE stage_review_reason IS NOT NULL AND stage_review_notified_at IS NULL").all();
  const sent = [];
  for (const o of rows) {
    const at = Date.parse(o.stage_review_at || ''); if (!Number.isFinite(at)) continue;
    const mins = (nowMs - at) / 60000; if (mins < REVIEW_NOTIFY_MIN) continue;
    const stamp = new Date(nowMs).toISOString();
    try {
      D.db.prepare('UPDATE operations SET stage_review_notified_at=? WHERE code=?').run(stamp, o.code);
      D.audit('النظام (مراجعة مرحلة)', 'stage_review_notified', 'operations', o.code, { after_minutes: Math.round(mins), reason: String(o.stage_review_reason || '').slice(0, 300) });
      sent.push(o.code);
      NT.safe(() => NT.notify(NT.staffExact(['operations', 'accountant', 'admin']), { title: 'مرحلة محتاجة قرار من ٣٠ دقيقة', body: `النقلة ${o.code}: ${String(o.stage_review_reason || '').slice(0, 160)}`, url: '/weigh/?code=' + o.code, tag: 'stage-review-' + o.code , type: 'trip'}));
    } catch (e) { console.error('stage review notify ' + o.code, e && e.message); }
  }
  return sent;
}
let timer = null;
function start() {
  if (timer) return;
  const run = () => { try { autoLock(Date.now()); } catch (e) { console.error('weighmatch tick', e && e.message); }
    try { notifyStaleReviews(Date.now()); } catch (e) { console.error('weighmatch review tick', e && e.message); } };
  setTimeout(run, 90 * 1000).unref ? setTimeout(run, 90 * 1000).unref() : null;
  timer = setInterval(run, 10 * 60 * 1000); if (timer.unref) timer.unref();
}

module.exports = { route, start, autoLock, notifyStaleReviews, REVIEW_NOTIFY_MIN, ensure, freezeTol, W, GATE, KIND_LOAD, KIND_UNLOAD, TOL_MAX, AUTO_HOURS, tolOf, diffOf };
