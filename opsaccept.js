'use strict';
// موافقة المالك وقبول السواق قبل بداية الرحلة (قرار محمد 2026-12-07 عبر Main).
//
// الترتيب: الرحلة تتفتح «بانتظار موافقة المالك» → المالك يوافق → «بانتظار قبول السواق» → السواق يقبل → «مقبولة» → تبدأ.
// لو الشاحنة ملك الشركة (مفيش مورد ولا مالك على الشاحنة) الخطوتين بيتخطّوا تلقائيًا والرحلة تبقى «مقبولة» زي الأول.
// الحالة مش متخزنة كعمود واحد: بتتحسب من قرارين متخزنين (owner_ok / driver_ok) + ملكية الشاحنة،
// عشان الرحلات القديمة اللي بدأت خلاص تفضل مقبولة ومتتقفلش على حد.
//
// الجداول: ٨ أعمدة جديدة nullable على operations (بتتضاف أول استخدام، ALTER آمن).
// كل قرار بيتسجل في سجل التدقيق بالاسم والوقت، والرفض بيقفل الرحلة بسبب مكتوب.

const D = require('./db');

const PAST_START = ['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
const YES = 'نعم';
const NO = 'لا';
const WAIT_PRICE = 'بانتظار موافقة المورد على السعر';   // EX-102: وضع السعر اللي بيوقف النقلة لحد موافقة المورد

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
  try { return D.db.prepare('SELECT code,owner1,owner2,supplier FROM trucks WHERE code=?').get(String(code)) || null; } catch (e) { return null; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — مش قايمة ولا عدّاد
}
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

// الحالة الحالية للرحلة
function stateOf(o) {
  if (!o) return 'accepted';
  const st = String(o.status || '');
  if (o.driver_ok === NO) return 'rejected_driver';
  if (o.owner_ok === NO) return 'rejected_owner';
  if (st === 'ملغاة') return 'canceled';
  if (PAST_START.includes(st)) return 'accepted';   // بدأت خلاص — عدّت الخطوتين
  if (!isThirdParty(o.truck)) return 'accepted';     // شاحنة الشركة: مفيش مالك مختلف
  if (String(o.price_mode || '').trim() === WAIT_PRICE && o.owner_ok !== YES) return 'pending_owner';   // EX-102: بوابة المورد بتتحقق في وضع «بانتظار» بس
  if (o.driver_ok !== YES) return 'pending_driver';
  return 'accepted';
}

// بوابة بدء المراحل: نفس شروط driver/status بالحرف — مستخدمة في مسار أحداث المراحل كمان
// عشان السواق ما يسجّلش مرحلة قبل ما يقبل الرحلة (أو قبل موافقة المورد في وضع «بانتظار»).
function startBlock(o) {
  if (!o) return null;
  if (PAST_START.includes(String(o.status || ''))) return null;
  if (String(o.driver_ok || '') === NO) return 'انت رفضت الرحلة دي. كلّم غرفة التشغيل قبل أي حركة.';
  if (String(o.price_mode || '').trim() === WAIT_PRICE && isThirdParty(o.truck) && String(o.owner_ok || '') !== YES) return 'الرحلة بانتظار موافقة المورد على السعر — مش هتبدأ قبل ما يوافق.';
  try { if (o && o.offer) { const _of = D.db.prepare('SELECT price_confirm_at FROM offers WHERE code=?').get(String(o.offer));   // بند 168: مفيش بدء رحلة قبل تأكيد العميل للسعر كتابةً
    if (!_of || !_of.price_confirm_at) return 'العميل لسه ما أكّدش السعر النهائي كتابةً — مينفعش تبدأ الرحلة قبل تأكيده.'; } } catch (e) { /* العرض مش موجود: منمنعش */ }
  if (String(o.driver_ok || '') !== YES) return 'لازم تقبل الرحلة الأول من شاشة «رحلاتي» قبل ما تسجّل أي مرحلة.';
  // بند ١٦٨: مفيش حركة رحلة قبل تأكيد العميل للسعر النهائي كتابةً.
  // بيطبق على الرحلات اللي جاية من عرض سعر (فيها sales_quote). الرحلات اللي جاية من عرض عميل
  // مباشرة مالهاش رقم عرض، فالتأكيد عليها محتاج ربط تاني — بند مفتوح مش حارس مكسور.
  try {
    const _f = D.db.prepare('SELECT f.sales_quote AS sq FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?').get(String(o.code || ''));
    const _ref = _f && _f.sq ? String(_f.sq) : null;
    if (_ref) { const _c = require('./salesconfirmstore').gate(D.db).canActivate(_ref); if (!_c.allowed) return 'الرحلة واقفة: ' + _c.missing + ' — لازم تأكيد العميل للسعر قبل أي حركة.'; }
  } catch (e) { /* فشل الاستعلام ما يقفلش حركة السواقين — الحارس بيرجع مفتوح ومش بيسجّل */ }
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

// 2026-12-15 (بند ٥ — إشعارات الرفض): الرفض لازم يوصل للطرف التاني وللي أسند العربية، مش للعمليات بس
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

// 2026-12-15 (قرار محمد عبر Main): العميل بيتبعتله إشعار رفض بصياغة محايدة — مفيش سبب ومفيش وعد بعربية تانية
function clientOf(opCode) {
  try { const o = D.db.prepare('SELECT offer FROM operations WHERE code=?').get(String(opCode || '')); if (!o || !o.offer) return '';
    const f = D.db.prepare('SELECT client FROM offers WHERE code=?').get(String(o.offer)); return (f && f.client) || ''; } catch (e) { return ''; }
}
function notifyClientRefused(code) {
  const cl = clientOf(code); if (!cl) return;
  notifyUsers(require('./notify').party(cl), { title: 'تحديث على رحلتك', body: 'مش قادرين ننفذ الرحلة دي دلوقتي', url: '/client/#/trips', tag: 'oprefused-cl-' + code, type: 'trip', kind: 'op_refused', ref_type: 'trip', ref_code: code });
}

// موافقة/رفض المالك (من بوابة المورد أو المالك)
function decideOwner(u, partyCode, opCode, ok, note) {
  const o = get(opCode);
  const sides = sidesOf(truckOf(o.truck));
  if (!sides.length) throw err(400, 'الشاحنة دي ملك الشركة — مش محتاجة موافقة مالك');
  if (!sides.includes(String(partyCode || ''))) throw err(403, 'الشاحنة دي مش على حسابك');
  const st = stateOf(o);
  if (st !== 'pending_owner') throw err(400, st === 'pending_driver' || st === 'accepted' ? 'الرحلة عدّت مرحلة موافقة المالك' : 'الرحلة ' + label(st));
  const why = String(note || '').trim().slice(0, 300);
  if (!ok && !why) throw err(400, 'اكتب سبب الرفض');
  const at = D.now(), by = u.name || u.username || 'المالك';
  const patch = ok
    ? { owner_ok: YES, owner_ok_at: at, owner_ok_by: by, owner_ok_note: null }
    : { owner_ok: NO, owner_ok_at: at, owner_ok_by: by, owner_ok_note: why, status: 'ملغاة', cancel_reason: 'رفض المالك: ' + why };
  D.tx(() => {
    D.update('operations', o.code, patch, u.username);
    D.audit(u.username, ok ? 'op_owner_ok' : 'op_owner_reject', 'operations', o.code, { by, truck: o.truck, driver: o.driver, at, note: why || undefined });
    try { require('./pflow').event(o.code, ok ? 'owner_accept' : 'owner_reject', 'owner', u.username, null, why || null, 'portal'); } catch (e) {}
  });
  if (ok) {
    notifyUsers(driverUserIds(o.driver), { title: 'الرحلة مستنية قبولك', body: 'المالك وافق على رحلة ' + o.code + '. افتح التطبيق واقبل الرحلة عشان تبدأ.', url: '/driver/#/home', tag: 'opacc-' + o.code });
  } else {
    notifyUsers(staffIds(['ops_mgr', 'operations', 'admin']), { title: 'المالك رفض رحلة', body: o.code + ' — ' + why, url: '/staff/#/operations/' + encodeURIComponent(o.code), tag: 'oprej-' + o.code });
    notifyUsers(mergeIds(driverUserIds(o.driver), userIdsByName([o.assigned_by])).filter((id) => id !== u.id), { title: 'المالك رفض الرحلة', body: o.code + ' — ' + why, url: '/driver/#/home', tag: 'oprej-drv-' + o.code, type: 'trip', kind: 'op_refused', ref_type: 'trip', ref_code: o.code });
    notifyClientRefused(o.code);
  }
  return { ok: true, state: ok ? 'pending_driver' : 'rejected_owner', at };
}

// قبول/رفض السواق (من بوابة السواق)
function decideDriver(u, driverCode, opCode, ok, note) {
  const o = get(opCode);
  if (String(o.driver || '') !== String(driverCode || '')) throw err(403, 'الرحلة دي مش عليك');
  const st = stateOf(o);
  if (st !== 'pending_driver') throw err(400, st === 'pending_owner' ? 'الرحلة لسه مستنية موافقة المالك' : 'الرحلة ' + label(st));
  const why = String(note || '').trim().slice(0, 300);
  if (!ok && !why) throw err(400, 'اكتب سبب الرفض');
  const at = D.now(), by = u.name || u.username || 'السائق';
  const patch = ok
    ? { driver_ok: YES, driver_ok_at: at, driver_ok_by: by, driver_ok_note: null }
    : { driver_ok: NO, driver_ok_at: at, driver_ok_by: by, driver_ok_note: why, status: 'ملغاة', cancel_reason: 'رفض السواق: ' + why };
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

module.exports = { ensure, stateOf, label, view, decideOwner, decideDriver, isThirdParty, sidesOf, truckOf, PAST_START, startBlock };
