'use strict';
// h53: ترشيح الشاحنات للشحنات — قراءة بس، من غير أي حجز أو تغيير حالة.
//   مدخل: نوع البضاعة + من + إلى (+ الوزن لو موجود)
//   مخرج: شاحنات مرتبة، كل واحدة بسبب مكتوب، ولو لا نتيجة سبب واضح.
//   المسافة تقريبية بالخط المستقيم من آخر موقع معروف للشاحنة، وبتتكتب «حوالي».
//   كل طلب يُسجَّل (والذي اختير أو ليس له اختيار) لنحسب نسبة القبول.
const D = require('./db'); const K = require('./compute'); const CG = require('./cargo'); const LG = require('./licgate');

const READ = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
const ACTIVE_OPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const today = () => require('./dzday').today();   // 2026-12-18: يوم القاهرة (dzday)
const day = (v) => String(v || '').slice(0, 10);
const num = (v) => (v === null || v === undefined || v === '' ? null : (isFinite(+v) ? +v : null));

// المسافة بالخط المستقيم (كم) — تقريبية، لا مسار
function km(a, b) {
  if (!a || !b || a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const R = 6371, t = (x) => x * Math.PI / 180;
  const dLat = t(b.lat - a.lat), dLng = t(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

// تحويل نوع الجسم لكود نوع مقطورة قياسي — الطبقة نفسها في cargo.js (مصدر واحد)
const bodyCode = CG.codeOfBody;
const lastPos = (truck) => {
  const r = D.db.prepare("SELECT p.lat, p.lng, p.ts FROM track_points p WHERE p.operation IN (SELECT code FROM operations WHERE truck=?" + D.noTest('operations') + " ORDER BY id DESC LIMIT 5) ORDER BY p.ts DESC, p.id DESC LIMIT 1").get(String(truck || ''));
  return r ? { lat: r.lat, lng: r.lng, at: new Date(r.ts).toISOString() } : null;
};
const driverOfTruck = (truck) => {
  try { const l = D.db.prepare("SELECT driver FROM driver_links WHERE truck=? AND status='active' ORDER BY id DESC LIMIT 1").get(String(truck || '')); if (l && l.driver) return l.driver; } catch {}
  const o = D.db.prepare("SELECT driver FROM operations WHERE truck=?" + D.noTest('operations') + " AND driver IS NOT NULL AND driver<>'' ORDER BY id DESC LIMIT 1").get(String(truck || ''));
  return o ? o.driver : '';
};

function recommend(req) {
  const c = K.computeAll(); const t0 = today();
  const cargoCode = String(req.cargo || '');
  const cargo = D.db.prepare('SELECT * FROM cargo_types WHERE code=?').get(cargoCode);
  if (!cargo) return { error: 'نوع البضاعة غير موجود في القائمة' };
  const from = req.from ? D.db.prepare('SELECT * FROM places WHERE code=?').get(String(req.from)) : null;   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  const to = req.to ? D.db.prepare('SELECT * FROM places WHERE code=?').get(String(req.to)) : null;   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  if (req.from && !from) return { error: 'مكان التحميل غير مسجل في الأماكن' };
  if (req.to && !to) return { error: 'مكان التنزيل غير مسجل في الأماكن' };
  const tons = num(req.tons);
  const okTrailers = new Set((CG.mapOf()[cargoCode] || []));
  const okTrucks = CG.trucksOf(cargoCode);   // المركبات المطابقة للنوع: لو متسجلة بتضيّق الاختيار، ولو فاضية نرجع لسلوك المقطورات القديم بالحرف
  const byVehicles = okTrucks.length > 0;
  const trName = {}; for (const t of D.db.prepare('SELECT code, name_ar FROM trailer_types').all()) trName[t.code] = t.name_ar;
  const busy = new Set(D.db.prepare("SELECT truck FROM operations WHERE status IN ('جاري التنفيذ','تم التحميل','في الطريق')" + D.noTest('operations')).all().map(r => r.truck));
  const trucks = c.R.trucks || [];
  const out = [], need = []; const why = { noType: 0, small: 0, busy: 0, noDriver: 0, badDocs: 0, carrier: 0 };   // out: قابلة للتشغيل، need: محتاجة سائق (مش بتترشح فوق)
  const carrierOf = new Map();   // بند 526: رخصة النقل البري للناقل — نفس بوابة licgate اللي بتقفل النقلة، بتتحسب مرة لكل مورد
  for (const t of trucks) {
    if (String(t.approval || '') === 'مرفوض') continue;
    const trl = t.trailer ? (c.maps.trl.get(t.trailer) || null) : null;
    const trTypeCode = bodyCode(t.body_type) || bodyCode(t.type) || (trl ? bodyCode(trl.type) : '');   // النوع القياسي المختار من شاشة الشاحنة الأول، وبعدها نوع الشاحنة الحر، وبعدها نوع المقطورة
    const typeOk = byVehicles ? okTrucks.includes(String(t.type || '').trim()) : (!!trTypeCode && okTrailers.has(trTypeCode));
    const cap = num(t.tons);
    const capOk = tons == null ? true : (cap != null && cap >= tons);
    const isBusy = busy.has(t.code);
    const drvCode = driverOfTruck(t.code);
    const drv = drvCode ? D.db.prepare('SELECT code, name, license_exp, status FROM drivers WHERE code=?').get(String(drvCode)) : null;   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    const drvOk = !!(drv && (!drv.license_exp || day(drv.license_exp) >= t0));
    const truckDocOk = (!t.head_exp || day(t.head_exp) >= t0) && (!t.insurance_exp || day(t.insurance_exp) >= t0);
    const spCode = String(t.supplier || '');
    let cg = carrierOf.get(spCode); if (!cg) { cg = LG.carrier(c.maps.par.get(spCode) || null); carrierOf.set(spCode, cg); }
    if (!typeOk) { why.noType++; continue; }
    if (!capOk) { why.small++; continue; }
    if (isBusy) { why.busy++; continue; }
    if (!cg.ok) { why.carrier++; continue; }   // بند 526: ناقل رخصة نقله منتهية مايتعرضش في الترشيح أصلاً (النقلة كانت هتتقفل عليه في licgate.assert)
    if (!drvOk) why.noDriver++;
    if (!truckDocOk) why.badDocs++;
    const pos = lastPos(t.code); const d = from ? km(pos, { lat: from.lat, lng: from.lng }) : null; const dTo = to ? km(pos, { lat: to.lat, lng: to.lng }) : null;
    const parts = [];
    parts.push('فاضية');
    // h54b: المسافة للتحميل وللتنزيل — الاتنين بيدخلوا في الترتيب، ومكتوبين «حوالي»
    if (d != null && dTo != null) parts.push(`على حوالي ${d} كم من التحميل وحوالي ${dTo} كم من التنزيل`);
    else if (d != null) parts.push(`على حوالي ${d} كم من التحميل`);
    else if (dTo != null) parts.push(`على حوالي ${dTo} كم من التنزيل`);
    else parts.push('المسافة غير معروفة (لا موقع مسجل)');
    parts.push(cap != null ? `سعتها ${cap} طن` : 'السعة غير مسجلة');
    parts.push(drvOk ? `معاها سائق (${drv.name || drv.code})` : (drv ? `سائقها ${drv.name || drv.code} رخصته غير سارية` : 'من غير سائق مربوط'));
    parts.push(truckDocOk ? 'مستنداتها سليمة' : 'مستنداتها ناقصة أو منتهية');
    if (cg.state === 'ينتهي قريباً') parts.push(`رخصة نقل الناقل تنتهي خلال ${cg.days} يوم`);
    else if (cg.state === 'غير مسجل') parts.push('رخصة نقل الناقل مش مسجلة');
    if (trl && trl.license_exp && day(trl.license_exp) < t0) parts.push('ترخيص المقطورة منتهي');
    const trip = (d != null && dTo != null) ? d + dTo : (d != null ? d : dTo);   // إجمالي الطريق (تحميل + تنزيل) لو المسافتين معروفين
    const score = 40 + (capOk ? 20 : 0) + (drvOk ? 15 : 0) + (truckDocOk ? 10 : 0) + (trip != null ? Math.max(0, 20 - trip / 40) : 0) - (truckDocOk ? 0 : 10);
    const row = { truck: t.code, plate: t.head_plate || t.code, trailer: t.trailer || '', trailer_type: trTypeCode ? (trName[trTypeCode] || trTypeCode) : '', tons: cap, driver: drvCode || '', driver_name: drv ? drv.name : '', distance_km: d, distance_to_km: dTo, distance_note: (d != null || dTo != null) ? 'حوالي' : null, trip_km: trip, score: Math.round(score), reason: parts.join('، ') };
    (drvOk ? out : need).push(row);   //     (drvOk ? out : need).push(row);   // الذي من غير سائق لا يُوضع في قمة القائمة — ينزل قسمًا وحده
  }
  out.sort((a, b) => b.score - a.score || (a.distance_km == null ? 1e9 : a.distance_km) - (b.distance_km == null ? 1e9 : b.distance_km));
  need.sort((a, b) => b.score - a.score || (a.distance_km == null ? 1e9 : a.distance_km) - (b.distance_km == null ? 1e9 : b.distance_km));
  let none = '';
  if (!out.length) {
    const bits = [];
    if (why.noType) bits.push(byVehicles ? `لا شاحنة من نوع ${okTrucks.join(' أو ')} في الأسطول (${why.noType} شاحنة من نوع آخر)` : `لا مقطورة ${[...okTrailers].map(x => trName[x] || x).join(' أو ')} في الأسطول (${why.noType} شاحنة من نوع آخر)`);
    if (why.small) bits.push(`${why.small} شاحنة سعتها أقل من ${tons} طن`);
    if (why.busy) bits.push(`${why.busy} شاحنة مشغولة على رحلة`);
    if (why.carrier) bits.push(`${why.carrier} شاحنة ناقلها رخصة نقله البري منتهية`);
    if (why.noDriver) bits.push(`${why.noDriver} شاحنة مستبعدة لعدم وجود سائق`);
    none = bits.length ? 'لا شاحنة مناسبة: ' + bits.join('، ') : 'لا شاحنات مسجلة مطابقة لنوع البضاعة هذا';
  }
  let priority = null; try { priority = require('./keyaccounts').priorityOf(req.client); } catch (e) { priority = null; }   // WP-34 (UJ-KA-3): أولوية الإسناد لكبار العملاء — ضاعت في دمج 7510e25f واترجعت
  return { rows: out.slice(0, 15), total: out.length, priority, needs_driver: need.slice(0, 10), total_needs_driver: need.length, needs_driver_note: need.length ? `${need.length} شاحنة مستبعدة لعدم وجود سائق (لن تعمل من دونه) — أنزلناها أدناه في قسم منفصل` : '', cargo: { code: cargo.code, name: cargo.name_ar }, from: from ? { code: from.code, name: from.name } : null, to: to ? { code: to.code, name: to.name } : null, tons, none, distance_note: 'المسافات تقريبية بالخط المستقيم («حوالي») لحد ما محرك التوجيه يركب.' };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'recommend') return false;
  if (!READ.includes(u.role)) throw forbid('ترشيح الشاحنات للتشغيل والمبيعات والإدارة');
  if (method === 'POST' && (!p[1] || p[1] === 'ask')) {
    const b = await readBody(req);
    const r = recommend(b);
    if (r.error) throw bad(r.error);
    const ins = D.db.prepare('INSERT INTO rec_requests (at, asked_by, client, cargo, tons, from_place, to_place, trucks_count, no_result_reason, note) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(D.now(), u.username, String(b.client || '').slice(0, 80), String(b.cargo || ''), num(b.tons), String(b.from || ''), String(b.to || ''), r.total, r.none || null, String(b.note || '').slice(0, 200));
    return send(res, 200, Object.assign({ id: Number(ins.lastInsertRowid) }, r)), true;
  }
  if (method === 'POST' && p[1] === 'choose') {
    const b = await readBody(req);
    const id = +b.id; const r = D.db.prepare('SELECT * FROM rec_requests WHERE id=?').get(id); if (!r) throw nf('الطلب غير موجود');
    if (b.none) D.db.prepare('UPDATE rec_requests SET chosen=NULL, no_choice_reason=?, decided_at=? WHERE id=?').run(String(b.why || '').slice(0, 200) || 'لا اختيار', D.now(), id);
    else D.db.prepare('UPDATE rec_requests SET chosen=?, no_choice_reason=NULL, decided_at=? WHERE id=?').run(String(b.truck || ''), D.now(), id);
    return send(res, 200, { ok: true }), true;
  }
  if (method === 'GET') {   // سجل الطلبات (لحساب نسبة القبول)
    const _raw = D.db.prepare('SELECT * FROM rec_requests ORDER BY id DESC LIMIT 200').all();
    // 2026-12-22: أولوية الإسناد — طلب العميل الكبير قبل الأصغر في سجل الطلبات.
    //   isKey/orderForAssignment من keyaccounts (كانوا ضاعوا في دمج 7510e25f ورجعوا).
    //   أي فشل في التصنيف مابيوقفش الشاشة: الصفوف تفضل بترتيبها الأصلي بلا ka.
    let rows = _raw;
    try {
      const KA = require('./keyaccounts');
      const withKa = _raw.map((r) => Object.assign({}, r, { ka: KA.isKey(r.client) }));
      rows = KA.orderForAssignment(withKa, (r) => r.client);
    } catch (e) { rows = _raw; }
    const asked = rows.length, chosen = rows.filter(r => r.chosen).length;
    return send(res, 200, { rows, asked, chosen, rate: asked ? Math.round(100 * chosen / asked) : null }), true;
  }
  throw nf();
}

module.exports = { route, recommend, km };
