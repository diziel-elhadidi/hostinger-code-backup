'use strict';
// موافقة المالك وقبول السواق قبل بداية الرحلة (قرار محمد 2026-12-07 عبر Main).
//
// الترتيب: الرحلة تتفتح «بانتظار موافقة المالك» → المالك يوافق → «بانتظار قبول السواق» → السواق يقبل → «مقبولة» → تبدأ.
// لو الشاحنة ملك الشركة (لا مورد ولا مالك على الشاحنة) الخطوتان تُتخطيان تلقائيًا والرحلة تبقى «مقبولة» كما قبل.
// الحالة غير مخزنة كعمود واحد: تُحسب من قرارين مخزنين (owner_ok / driver_ok) + ملكية الشاحنة،
// حتى تبقى الرحلات القديمة التي بدأت بالفعل مقبولة ولا تُقفل على أحد.
//
// الجداول: ٨ أعمدة جديدة nullable على operations (بتتضاف أول استخدام، ALTER آمن).
// كل قرار يُسجَّل في سجل التدقيق بالاسم والوقت، والرفض يُقفل الرحلة بسبب مكتوب.

const D = require('./db');

const PAST_START = ['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
const YES = 'نعم';
const NO = 'لا';
const WAIT_PRICE = 'بانتظار موافقة المورد على السعر';   // EX-102: وضع السعر الذي يوقف النقلة حتى موافقة المورد
// بند PRICE-MODE-BRANCH-ON-LABEL (٢٠٢٥-١٢-٢٥): المقارنة كانت على **النص الظاهر** بالحرف، وقايمة
// `price_modes` قابلة للتعديل من الإعدادات — فأي إعادة صياغة كانت بتكسر بوابة المورد في السكوت.
// بنطابق بالمعنى: أي وضع فيه «انتظار» = بانتظار موافقة المورد، مع تطبيع عربي (همزات · ة/ه · مسافات).
const _normPm = (v) => String(v == null ? '' : v).trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/\s+/g, ' ');
function isWaitPrice(v) {
  const s = _normPm(v);
  if (!s) return false;
  if (s === _normPm(WAIT_PRICE)) return true;
  return /انتظار/.test(s);
}

const COLS = [
  ['owner_ok', 'TEXT'], ['owner_ok_at', 'TEXT'], ['owner_ok_by', 'TEXT'], ['owner_ok_note', 'TEXT'],
  ['driver_ok', 'TEXT'], ['driver_ok_at', 'TEXT'], ['driver_ok_by', 'TEXT'], ['driver_ok_note', 'TEXT'],
  ['price_mode', 'TEXT'],   // EX-102: سعر مسند (افتراضي) أو بانتظار موافقة المورد على السعر
];

let _ready = false;
function ensure() {
  if (_ready) return;
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name));
    for (const [n, t] of COLS) if (!have.has(n)) { try { D.db.prepare('ALTER TABLE operations ADD COLUMN ' + n + ' ' + t).run(); } catch (e) { /* موجودة */ } }
  } catch (e) { /* الجدول مش موجود بعد */ }
  _ready = true;
}

const LBL = {
  pending_owner: 'بانتظار موافقة المالك',
  pending_driver: 'بانتظار قبول السواق',
  accepted: 'مقبولة',
  rejected_owner: 'مرفوضة — المالك رفض',
  rejected_driver: 'مرفوضة — السواق رفض',
  canceled: 'ملغاة',
};
const label = (s) => LBL[s] || String(s || '');

const err = (status, msg) => Object.assign(new Error(msg), { status });

function truckOf(code) {
  if (!code) return null;
  try { return D.db.prepare('SELECT code,owner1,owner2,supplier FROM trucks WHERE code=?').get(String(code)) || null; } catch (e) { return null; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
}
// 2026-12-15 (إصلاح عطل لايف): sidesOf كانت تنادي ownersOfTruck وهي غير موجودة → /api/portal/home يرجع 500
// لأي حساب طرف عنده نقلة. المصدر واحد: أعمدة العربية + جدول روابط المالك النشطة.
// 2026-12-15 (إصلاح عطل لايف): sidesOf كانت بتنادي ownersOfTruck وهي مش موجودة → /api/portal/home بيرجع 500
// لأي حساب طرف عنده نقلة. المصدر واحد: أعمدة العربية + جدول روابط المالك النشطة.
function ownersOfTruck(code) {
  const out = new Set();
  const t = truckOf(code);
  if (t) for (const x of [t.owner1, t.owner2]) { const v = String(x || '').trim(); if (v) out.add(v); }
  try { for (const r of D.db.prepare("SELECT owner_party FROM truck_owner_links WHERE truck=? AND status='نشط'").all(String(code || ''))) { const v = String((r && r.owner_party) || '').trim(); if (v) out.add(v); } } catch (e) {}
  return [...out];
}
function sidesOf(t) {
  if (!t) return [];
  const out = new Set();
  for (const x of [t.supplier].concat(ownersOfTruck(t.code))) { const v = String(x || '').trim(); if (v) out.add(v); }
  return [...out];
}
function isThirdParty(truckCode) { return sidesOf(truckOf(truckCode)).length > 0; }

// UJ-SEC-PARTYROLES (قرار محمد ٢١ ديسمبر ٢٠٢٦) — بوابة واحدة لاعتماد شحنة العربية:
//   ١) الاعتماد من مالك العربية نفسه أو مسؤول التشغيل اللي هو عيّنه — مش من أي حد عنده دور «مالك»، ومش أي موظف.
//      «مسؤول التشغيل» = عضو فريق على نفس حساب الطرف بصلاحية «يوافق على الشحنة» (orgteam) — مفيش دور جديد.
//   ٢) عربية مسجلة باسم الشركة (مفيش مالك ولا مورد عليها) — ديزل هي اللي بتعتمدها بمسار الشركة، مش مالك خارجي.
//   ٣) الاعتماد مربوط بالعربية: الطرف لازم تكون العربية على اسمه (مالك أو المورد اللي سجّلها).
// كل مسار بيعتمد أو يبدأ شحنة لازم يعدي من هنا — مش فحص صلاحية مكتوب بالإيد في الراوت.
// UJ-ORG-17 (قرار محمد ٢١ ديسمبر ٢٠٢٦): صلاحية «يوافق على الشحنة» على مستوى الحساب لا العربية —
//   صاحب الحساب بيمنحها لعضو بعينه (orgteam) وطلب الشحنة صلاحية تانية خالص، والاتنين ما يتخلطوش.
//   وعربية مسجّلة باسم ديزل نفسها (مفيش مالك ولا مورد عليها) اعتمادها بيد ديزل، مش من بوابة مالك.
const DIESEL_APPROVE_ROLES = ['admin', 'executive', 'operations', 'ops_mgr'];
function shipmentApproval(u) {
  const OT = require('./orgteam');
  return { allowed: OT.can(u, 'approve_shipment') === true, role: OT.roleOf(u), member: OT.isMember(u), why: OT.ERR.approve_shipment };
}
function approveAuthority(u, partyCode, truckCode) {
  const t = truckOf(truckCode);
  if (!t) return { ok: false, code: 'no_truck', why: 'العربية غير موجودة' };
  const sides = sidesOf(t);
  // عربية الشركة: مفيش مالك ولا مورد عليها — الاعتماد بيد ديزل (التشغيل/الإدارة)، وأي حد تاني ممنوع
  if (!sides.length) {
    if (u && DIESEL_APPROVE_ROLES.includes(String(u.role || ''))) return { ok: true, truck: String(t.code), code: 'company', by: 'diesel' };
    return { ok: false, code: 'company', why: 'هذه العربية مسجلة باسم الشركة — اعتماد شحنتها بيد ديزل (التشغيل أو الإدارة)، مش من بوابة مالك' };
  }
  if (sides.indexOf(String(partyCode || '')) < 0) return { ok: false, code: 'not_yours', why: 'هذه الشحنة ليست على حسابك — الاعتماد على عربياتك أنت فقط' };
  const OT = require('./orgteam');
  if (OT.isMember(u) && shipmentApproval(u).allowed !== true) return { ok: false, code: 'not_designated', why: OT.ERR.approve_shipment };
  return { ok: true, truck: String(t.code) };
}

// الحالة الحالية للرحلة
function stateOf(o) {
  if (!o) return 'accepted';
  const st = String(o.status || '');
  if (o.driver_ok === NO) return 'rejected_driver';
  if (o.owner_ok === NO) return 'rejected_owner';
  if (st === 'ملغاة') return 'canceled';
  if (PAST_START.includes(st)) return 'accepted';   //   بدأت بالفعل — تجاوزت الخطوتين
  if (!isThirdParty(o.truck)) return 'accepted';     //   مركبة الشركة: لا مالك مختلف
  if (isWaitPrice(o.price_mode) && o.owner_ok !== YES) return 'pending_owner';   // EX-102: بوابة المورد بتتحقق في وضع «بانتظار» بس
  if (o.driver_ok !== YES) return 'pending_driver';
  return 'accepted';
}

// بوابة بدء المراحل: نفس شروط driver/status بالحرف — مستخدمة في مسار أحداث المراحل أيضًا
// حتى لا يسجّل السائق مرحلة قبل أن يقبل الرحلة (أو قبل موافقة المورد في وضع «بانتظار»).
function startBlock(o) {
  if (!o) return null;
  if (PAST_START.includes(String(o.status || ''))) return null;
  if (String(o.driver_ok || '') === NO) return 'أنت رفضت هذه الرحلة. تواصل مع غرفة التشغيل قبل أي حركة.';
  if (isWaitPrice(o.price_mode) && isThirdParty(o.truck) && String(o.owner_ok || '') !== YES) return 'الرحلة بانتظار موافقة المورد على السعر — لن تبدأ قبل أن يوافق.';
  if (String(o.driver_ok || '') !== YES) return 'لازم تقبل الرحلة الأول من شاشة «رحلاتي» قبل ما تسجّل أي مرحلة.';
  return null;
}

function get(opCode) {
  ensure();
  const o = D.db.prepare('SELECT * FROM operations WHERE code=?' + D.noTest('operations')).get(String(opCode || ''));
  if (!o) throw err(404, 'الرحلة غير موجودة');
  return o;
}

function notifyUsers(ids, payload) {
  try { if (ids.length) require('./notify').notify(ids, payload); } catch (e) { /* الإشعار مش شرط */ }
}
function staffIds(roles) { try { return require('./notify').staff(roles); } catch (e) { return []; } }
function driverUserIds(driverCode) {
  try { return D.db.prepare("SELECT id FROM users WHERE role='driver' AND party=? AND active=1").all(String(driverCode || '')).map((r) => r.id); } catch (e) { return []; }
}

// 2026-12-15 (بند ٥ — إشعارات الرفض): الرفض يجب أن يصل للطرف الآخر وللذي أسند العربية، لا للعمليات فقط
function sideUserIds(truckCode) {
  const ids = [];
  try { for (const code of sidesOf(truckOf(truckCode))) { for (const id of require('./notify').party(code)) if (id) ids.push(id); } } catch (e) {}
  return ids;
}
function userIdsByName(names) {
  const ids = [];
  for (const nm of (names || [])) { const v = String(nm || '').trim(); if (!v) continue;
    try { const r = D.db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(v); if (r && r.id) ids.push(r.id); } catch (e) {} }
  return ids;
}
function mergeIds() { const out = new Set(); for (let k = 0; k < arguments.length; k++) for (const id of (arguments[k] || [])) if (id) out.add(id); return [...out]; }

// 2026-12-15 (قرار محمد عبر Main): العميل يُرسَل له إشعار رفض بصياغة محايدة — لا سبب ولا وعد بعربية أخرى
function clientOf(opCode) {
  try { const o = D.db.prepare('SELECT offer FROM operations WHERE code=?').get(String(opCode || '')); if (!o || !o.offer) return '';
    const f = D.db.prepare('SELECT client FROM offers WHERE code=?').get(String(o.offer)); return (f && f.client) || ''; } catch (e) { return ''; }
}
function notifyClientRefused(code) {
  const cl = clientOf(code); if (!cl) return;
  notifyUsers(require('./notify').party(cl), { title: 'تحديث على رحلتك', body: 'بندوّر على عربية تانية لرحلتك', url: '/client/#/trips', tag: 'oprefused-cl-' + code, type: 'trip', kind: 'op_refused', ref_type: 'trip', ref_code: code });
}

// موافقة/رفض المالك (من بوابة المورد أو المالك)
function decideOwner(u, partyCode, opCode, ok, note) {
  const o = get(opCode);
  const auth = approveAuthority(u, partyCode, o.truck);   // UJ-SEC-PARTYROLES: مالك العربية أو مسؤول التشغيل اللي عيّنه، وعلى عربيته هو بس
  if (!auth.ok) throw err(auth.code === 'company' ? 400 : 403, auth.why);
  const st = stateOf(o);
  require('./assignmentgates').need(o, 'owner');   // ASSIGNMENT-GATES: owner needs client first
  // OWNER-GATE-MESSAGE-TRUTH (٣٠/١٢/٢٠٢٦): الرسالة كانت بتقول «عدّت مرحلة موافقة المالك» لأي حالة مش pending_owner،
  //   حتى لو البوابة مش مطبّقة أصلًا لأن وضع السعر مش «بانتظار موافقة المورد». الرسالة بقت تقول السبب الحقيقي.
  if (st !== 'pending_owner') throw err(400, (st === 'pending_driver' || st === 'accepted')
    ? (isWaitPrice(o.price_mode) ? 'الرحلة عدّت مرحلة موافقة المالك' : 'موافقة المالك مش مطلوبة في وضع السعر الحالي (' + String(o.price_mode || '—') + ') — البوابة بتتحقق في وضع «بانتظار موافقة المورد على السعر»')
    : 'الرحلة ' + label(st));
  const why = String(note || '').trim().slice(0, 300);
  if (!ok && !why) throw err(400, 'اكتب سبب الرفض');
  const at = D.now(), by = u.name || u.username || 'المالك';
  if (ok) require('./assignmentgates').pass(o, 'owner', u.username);   // ASSIGNMENT-GATES
  const patch = ok
    ? { owner_ok: YES, owner_ok_at: at, owner_ok_by: by, owner_ok_note: null }
    : { owner_ok: NO, owner_ok_at: at, owner_ok_by: by, owner_ok_note: why, status: 'قيد التفاوض', cancel_reason: 'رفض المالك: ' + why };
  D.tx(() => {
    D.update('operations', o.code, patch, u.username);
    D.audit(u.username, ok ? 'op_owner_ok' : 'op_owner_reject', 'operations', o.code, { by, truck: o.truck, driver: o.driver, at, note: why || undefined });
    try { require('./pflow').event(o.code, ok ? 'owner_accept' : 'owner_reject', 'owner', u.username, null, why || null, 'portal'); } catch (e) {}
  });
  if (ok) {
    notifyUsers(driverUserIds(o.driver), { title: 'الرحلة مستنية قبولك', body: 'المالك وافق على رحلة ' + o.code + '. افتح التطبيق واقبل الرحلة لتبدأ.', url: require('./driverurl').forTrip(o.code), tag: 'opacc-' + o.code });
  } else {
    notifyUsers(staffIds(['ops_mgr', 'operations', 'admin']), { title: 'المالك رفض رحلة', body: o.code + ' — ' + why, url: '/staff/#/operations/' + encodeURIComponent(o.code), tag: 'oprej-' + o.code });
    notifyUsers(mergeIds(driverUserIds(o.driver), userIdsByName([o.assigned_by])).filter((id) => id !== u.id), { title: 'المالك رفض الرحلة', body: o.code + ' — ' + why, url: require('./driverurl').forTrip(o.code), tag: 'oprej-drv-' + o.code, type: 'trip', kind: 'op_refused', ref_type: 'trip', ref_code: o.code });
    notifyClientRefused(o.code);
  }
  return { ok: true, state: ok ? 'pending_driver' : 'rejected_owner', at };
}

// قبول/رفض السواق (من بوابة السواق)
function decideDriver(u, driverCode, opCode, ok, note) {
  const o = get(opCode);
  if (String(o.driver || '') !== String(driverCode || '')) throw err(403, 'هذه الرحلة ليست عليك');
  const st = stateOf(o);
  if (st !== 'pending_driver') throw err(400, st === 'pending_owner' ? 'الرحلة لا تزال في انتظار موافقة المالك' : 'الرحلة ' + label(st));
  const why = String(note || '').trim().slice(0, 300);
  if (!ok && !why) throw err(400, 'اكتب سبب الرفض');
  const at = D.now(), by = u.name || u.username || 'السائق';
  const patch = ok
    ? { driver_ok: YES, driver_ok_at: at, driver_ok_by: by, driver_ok_note: null }
    : { driver_ok: NO, driver_ok_at: at, driver_ok_by: by, driver_ok_note: why, status: 'قيد التفاوض', cancel_reason: 'رفض السواق: ' + why };
  D.tx(() => {
    D.update('operations', o.code, patch, u.username);
    D.audit(u.username, ok ? 'op_driver_accept' : 'op_driver_reject', 'operations', o.code, { by, driver: o.driver, truck: o.truck, at, note: why || undefined });
    try { require('./pflow').event(o.code, ok ? 'driver_accept' : 'driver_reject', 'driver', u.username, null, ok ? null : (why || 'رفض من غير سبب'), 'driver_app'); } catch (e) {}
  });
  if (ok) {
    notifyUsers(staffIds(['ops_mgr', 'operations']), { title: 'السواق قبل الرحلة', body: o.code + ' — ' + by + ' قبل الرحلة، جاهزة للبدء.', url: '/staff/#/operations/' + encodeURIComponent(o.code), tag: 'opacc-' + o.code });
  } else {
    notifyUsers(staffIds(['ops_mgr', 'operations', 'admin']), { title: 'السواق رفض رحلة', body: o.code + ' — ' + why, url: '/staff/#/operations/' + encodeURIComponent(o.code), tag: 'oprej-' + o.code });
    notifyUsers(mergeIds(sideUserIds(o.truck), userIdsByName([o.assigned_by])).filter((id) => id !== u.id), { title: 'السواق رفض الرحلة', body: o.code + ' — ' + why, url: '/supplier/#/trips', tag: 'oprej-side-' + o.code, type: 'trip', kind: 'op_refused', ref_type: 'trip', ref_code: o.code });
    notifyClientRefused(o.code);
  }
  return { ok: true, state: ok ? 'accepted' : 'rejected_driver', at };
}

// للعرض: { state, label, can_act, mine }
function view(o, side, code) {
  const st = stateOf(o);
  const sides = sidesOf(truckOf(o && o.truck));
  return {
    state: st,
    label: label(st),
    can_act: side === 'owner' ? (st === 'pending_owner' && sides.includes(String(code || ''))) : (st === 'pending_driver' && String((o && o.driver) || '') === String(code || '')),
  };
}

module.exports = { ensure, isWaitPrice, stateOf, label, view, decideOwner, decideDriver, isThirdParty, sidesOf, truckOf, approveAuthority, shipmentApproval, DIESEL_APPROVE_ROLES, PAST_START, startBlock };
