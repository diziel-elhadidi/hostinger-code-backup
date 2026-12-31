'use strict';
// 2026-12-08 (قرار محمد عبر Main): لا نقلة تبدأ إلا بعد تحقق كامل من السائق.
//   البوابات: رخصة سارية + رقم قومي مسجل + صورة وجه مرجعية معتمدة من الأدمن (مستند في المستودع) + حساب السائق غير موقوف.
//   الصورة نفسها لا تُخزن على جدول السواق: نحفظ رقم المستند (face_ref_doc) ومن اعتمده ومتى (face_ref_approved).
//   وقت بدء النقلة: سيلفي إجباري يتخزن في المستودع مربوط بالنقلة + الوقت والإحداثيات في سجل التحقق.
//   مطابقة الوش الآلية مؤجلة (خدمة مدفوعة) — مكانها دالة واحدة: faceMatch.
const D = require('./db');
try {
  const cols = new Set(D.db.prepare('PRAGMA table_info(drivers)').all().map((r) => r.name));
  if (!cols.has('face_ref_doc')) D.db.exec('ALTER TABLE drivers ADD COLUMN face_ref_doc TEXT');          // رقم المستند في المستودع
  if (!cols.has('face_ref_approved')) D.db.exec('ALTER TABLE drivers ADD COLUMN face_ref_approved TEXT'); // مين وامتى اعتمدها
  D.db.exec(`CREATE TABLE IF NOT EXISTS driver_verify_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, driver TEXT, at TEXT NOT NULL,
    lat REAL, lon REAL, selfie_doc TEXT, face_ref_doc TEXT, matched TEXT, by_user TEXT, note TEXT)`);
} catch (e) { /* أول تشغيل */ }

const TRIP_ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const WHY = {
  driver: 'لا يوجد سائق مسند إلى النقلة',
  account: 'حساب السائق موقوف أو غير مفعَّل',
  license: 'رخصة السائق منتهية أو غير مسجَّلة',
  nid: 'الرقم القومي غير مسجَّل (١٤ رقمًا)',
  face: 'لا توجد صورة وجه معتمدة — يرفع السائق صورته من مستنداته ويعتمدها الأدمن',
  // بند 384 (الموانع): رخصة + سجل + تأمين — التحقق على ديزل قبل أول نقلة. الرخصة متحققة فوق (license_exp)،
  // دول الاتنين الباقيين: مستند السجل التجاري ومستند التأمين لازم يبقوا مرفوعين ومعتمدين من الأدمن.
  registry: 'لا يوجد سجل تجاري/بطاقة معتمد — يرفعه السواق من مستنداته ويعتمده الأدمن',
  insurance: 'لا يوجد تأمين معتمد — يرفعه السواق من مستنداته ويعتمده الأدمن',
};
// مطابقة الوجه الآلية — مؤجلة بقرار محمد. null = غير متاحة؛ البوابة تعتمد على الصورة المرجعية المعتمدة.
function faceMatch(_selfieDoc, _refDoc) { return null; }
const today = require('./cairoday').todayISO;   // PL-575: تاريخ القاهرة مش UTC
// 2026-12-15 (قرار محمد عبر main): صورة الوش بتتقرا من مرفقات السواق المعتمدة — مش رقم مستند بيتكتب بإيد.
// المرفق المعتمد اللي نوعه «صورة» (أو «صورة وش»/«وش»). ولو مفيش، بنقبل رقم المستند المعتمد المسجّل على السجل (توافق مع القديم).
function faceDoc(d) {
  if (!d) return null;
  try {
    const row = D.db.prepare("SELECT id, kind, stored FROM attachments WHERE entity='drivers' AND ref_code=? AND kind IN ('صورة','صورة وجه','وش') AND COALESCE(review,'')='معتمد' ORDER BY id DESC LIMIT 1").get(String(d.code || ''));
    if (row) return row;
  } catch (e) { }
  if (String(d.face_ref_doc || '').trim() && String(d.face_ref_approved || '').trim()) {
    // ٢٥ ديسمبر ٢٠٢٦ (FACE-REF-NOT-LINKED): المرجع القديم كان بيتقبل كنص غير فاضي — حتى لو المستند
    // نفسه اتحذف من المستودع. يعني سواق بيعدّي بوابة الإسناد على صورة مش موجودة. دلوقتي المرجع لازم
    // يكون موجود فعلًا في documents (deleted_at فاضي)؛ ولو المستودع نفسه مش متاح بنرجع للسلوك القديم
    // بدل ما نقفل كل السواق — القفل على دليل، مش على غياب جدول.
    if (require('./faceref').alive(d.face_ref_doc)) return { id: d.face_ref_doc, kind: 'legacy' };
  }
  return null;
}
// بند 384/495 (الموانع): نفس أسلوب faceDoc فوق — مستند معتمد من نوع معيّن. بيتفعّل بعد إصلاح بند 495
// (driver.js REVIEW_DOCS) اللي خلى "بطاقة / سجل تجاري" و"تأمين" قابلين للاعتماد فعليًا من الأدمن.
function approvedDoc(d, kinds) {
  if (!d) return null;
  try {
    const row = D.db.prepare("SELECT id, kind FROM attachments WHERE entity='drivers' AND ref_code=? AND kind IN (" + kinds.map(() => '?').join(',') + ") AND COALESCE(review,'')='معتمد' ORDER BY id DESC LIMIT 1").get(String(d.code || ''), ...kinds);
    return row || null;
  } catch (e) { return null; }
}
function gate(o, c) {
  const cc = c || require('./compute').computeAll();
  const d = o && o.driver ? cc.maps.drv.get(String(o.driver)) : null;
  const missing = [];
  if (!d) missing.push('driver');
  else {
    if (require('./statuskeys').isInactive(d.status)) missing.push('account');
    const exp = String(d.license_exp || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exp) || exp < today()) missing.push('license');
    { const NG = require('./nidguard'); const nid = String(d.national_id || '').replace(/\s/g, ''); if (!/^\d{14}$/.test(nid) || (NG.isPh(d) && !NG.allowsPlaceholder())) missing.push('nid'); }   // 2026-12-09: الرقم المؤقت يعدّي على تيست بس
    if (!faceDoc(d)) missing.push('face');
    // 2026-12-21 (قرار محمد: «السواق ماله ومال السجل»): السجل التجاري مش وثيقة سواق — السواق فرد.
    //   كان الشرط ده بيقفل السواق اللي معندوش سجل تجاري. البطاقة بتتأكد من الرقم القومي فوق (nid)،
    //   والسجل التجاري يفضل مطلوب للمالك والوكيل ومزود الخدمة بس (assigngate).
    if (!approvedDoc(d, ['تأمين'])) missing.push('insurance');   // بند 384: تأمين معتمد
  }
  return { ok: missing.length === 0, missing, why: missing.map((k) => WHY[k]), driver: d || null };
}
// DRIVER-VERIFY-BEFORE-TRIP (قرار محمد 81178619 — أُكِّد ٣١/١٢): بوابة البدء على **التلاتة بس**:
// وش + رخصة سارية + رقم قومي. التأمين والحساب النشط مش من القرار — سايبينهم في البوابات التانية
// (licgate على مستندات العربية · assigngate عند الإسناد) ومسحوبين من هنا.
const START_KINDS = ['license', 'nid', 'face'];
// مفتاح تشغيل: drvgate_enabled. **افتراضيًا شغال** — المفتاح موجود عشان نقفله من الإعدادات
// من غير نشر لو الأرقام طلعت كارثية. `false`/0/'0' بس هي اللي بتقفله.
function startGateOn() {
  let S = {}; try { S = D.getSettings() || {}; } catch (e) { S = {}; }
  const v = S.drvgate_enabled;
  return !(v === false || v === 0 || v === '0' || String(v).toLowerCase() === 'false');
}
// كل عنصر ليه وضعين: 'block' (حاجز) أو 'warn' (تحذير والزرار شغال).
// الافتراضي من أرقام برود ٣١/١٢ (١٧٣ سواق · ١٠ بس كاملين · ١٦٣ ناقصهم صورة الوش):
// الرخصة والرقم القومي حاجز · صورة الوش تحذير — لحد ما محمد يقرر النهائي.
const MODE_DEFAULT = { license: 'block', nid: 'block', face: 'warn' };
const MODE_KEY = { license: 'drvgate_mode_license', nid: 'drvgate_mode_nid', face: 'drvgate_mode_face' };
function modeOf(kind) {
  let S = {}; try { S = D.getSettings() || {}; } catch (e) { S = {}; }
  const v = String(S[MODE_KEY[kind]] || '').trim().toLowerCase();
  if (v === 'block' || v === 'warn') return v;
  return MODE_DEFAULT[kind] || 'block';
}
function startGate(o, c) {
  if (!startGateOn()) return { ok: true, why: 'OFF', missing: [], warnings: [], off: true };
  const g = gate(o, c);
  const found = (g.missing || []).filter((k) => START_KINDS.includes(k));
  if (!found.length) return Object.assign({}, g, { ok: true, missing: [], why: [], warnings: [], warned: [] });
  const blocking = [], whyB = [], warnings = [], whyW = [];
  (g.missing || []).forEach((k, i) => {
    if (!START_KINDS.includes(k)) return;
    const w = (g.why && g.why[i]) || k;
    if (modeOf(k) === 'warn') { warnings.push(k); whyW.push(w); }
    else { blocking.push(k); whyB.push(w); }
  });
  return Object.assign({}, g, { ok: blocking.length === 0, missing: blocking, why: whyB, warnings, warned: whyW });
}
function assert(o, c) {
  const g = startGate(o, c);
  if (!g.ok) { const e = new Error('لن تبدأ النقلة قبل التحقق: ' + (g.why || []).join(' · ')); e.status = 400; e.gate = g; throw e; }
  return g;
}
// سجل بدء النقلة: سيلفي (مستند في المستودع) + الوقت + الإحداثيات
function logStart(o, { lat, lon, selfieDoc, byUser } = {}) {
  const cc = require('./compute').computeAll();
  const d = o && o.driver ? (cc.maps.drv.get(String(o.driver)) || {}) : {};
  D.db.prepare('INSERT INTO driver_verify_log(op,driver,at,lat,lon,selfie_doc,face_ref_doc,matched,by_user,note) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(String(o.code), String(o.driver || ''), new Date().toISOString(), lat == null ? null : +lat, lon == null ? null : +lon,
      selfieDoc ? String(selfieDoc).slice(0, 200) : null, String(d.face_ref_doc || '') || null,
      faceMatch(selfieDoc, d.face_ref_doc) || 'pending', String(byUser || ''), 'بدء نقلة');
}
// مفتاح التشغيل (قرار محمد عبر Main 2026-12-08): البوابة بتتفعل وتتقفل من إعدادات الشركة من غير نشر.
// drvgate_enabled = المفتاح (مقفول افتراضيًا)، drvgate_drivers = قايمة أكواد سواقين. فاضية = البوابة على كل السواقين،
// وفيه أكواد = البوابة تعمل على هؤلاء السائقين فقط (تجربة على سائق واحد دون إغلاق الباقي).
function cfg() {
  let S = {};
  try { S = D.getSettings() || {}; } catch (e) { S = {}; }
  const on = S.drvgate_enabled === true || S.drvgate_enabled === 1 || S.drvgate_enabled === '1' || S.drvgate_enabled === 'true';
  const list = Array.isArray(S.drvgate_drivers) ? S.drvgate_drivers.map(String).filter(Boolean) : [];
  return { on, list };
}
function applies(driver) {
  const { on, list } = cfg();
  if (!on) return false;
  if (!list.length) return true;
  return list.includes(String(driver || ''));
}
module.exports = { gate, startGate, startGateOn, modeOf, assert, logStart, faceMatch, faceDoc, applies, cfg, TRIP_ACTIVE, WHY, START_KINDS, MODE_DEFAULT, MODE_KEY };   // faceDoc: مكشوف للاختبار — نفس اللي البوابة بتقرا بيه
