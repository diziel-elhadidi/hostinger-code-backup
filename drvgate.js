'use strict';
// 2026-12-08 (قرار محمد عبر Main): مفيش نقلة تبدأ إلا بعد تحقق كامل من السواق.
//   البوابات: رخصة سارية + رقم قومي مسجل + صورة وش مرجعية معتمدة من الأدمن (مستند في المستودع) + حساب السواق مش موقوف.
//   الصورة نفسها مش بتتخزن على جدول السواق: بنحفظ رقم المستند (face_ref_doc) ومين اعتمده وامتى (face_ref_approved).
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
  driver: 'مفيش سواق مسند للنقلة',
  account: 'حساب السواق موقوف أو مش مفعّل',
  license: 'رخصة السواق منتهية أو مش مسجّلة',
  nid: 'الرقم القومي مش مسجّل (14 رقم)',
  face: 'مفيش صورة وش معتمدة — السواق يرفع صورته من مستنداته والأدمن يعتمدها',
  visa: 'تأشيرة معتمدة سارية مطلوبة للنقل الدولي — السواق يرفعها من مستنداته والأدمن يعتمدها بتاريخ انتهاء',
};
// مطابقة الوش الآلية — مؤجلة بقرار محمد. null = مش متاحة؛ البوابة بتعتمد على الصورة المرجعية المعتمدة.
function faceMatch(_selfieDoc, _refDoc) { return null; }
const today = () => new Date().toISOString().slice(0, 10);
// 2026-12-15 (قرار محمد عبر main): صورة الوش بتتقرا من مرفقات السواق المعتمدة — مش رقم مستند بيتكتب بإيد.
// المرفق المعتمد اللي نوعه «صورة» (أو «صورة وش»/«وش»). ولو مفيش، بنقبل رقم المستند المعتمد المسجّل على السجل (توافق مع القديم).
function faceDoc(d) {
  if (!d) return null;
  try {
    const row = D.db.prepare("SELECT id, kind, stored FROM attachments WHERE entity='drivers' AND ref_code=? AND kind IN ('صورة','صورة وش','وش') AND COALESCE(review,'')='معتمد' ORDER BY id DESC LIMIT 1").get(String(d.code || ''));
    if (row) return row;
  } catch (e) { }
  if (String(d.face_ref_doc || '').trim() && String(d.face_ref_approved || '').trim()) return { id: d.face_ref_doc, kind: 'legacy' };
  return null;
}
// 2026-12-16 (قرار محمد عبر Main): التأشيرة توقف بدء النقلة بس — مش إنشاء الطلب ولا إسناد السواق.
//   النقلة دولية لو النوع «نقل دولي» أو فيه دولة/منفذ جمركي على العرض أو النقلة.
//   التأشيرة المعتمدة لازم تكون سارية في تاريخ بدء النقلة، وتاريخ الانتهاء لازم يكون مسجّل (من غير تاريخ مفيش إثبات إنها سارية).
const INTL_TYPE = 'نقل دولي';
const VISA_KIND = 'تأشيرة';
function isIntl(o) {
  if (!o) return false;
  let f = {};
  try { if (o.offer) f = D.getRow('offers', String(o.offer)) || {}; } catch (e) { f = {}; }
  const tt = String(o.trip_type || f.trip_type || '').trim();
  const country = String(o.country || f.country || '').trim();
  const port = String(o.customs_port || f.customs_port || '').trim();
  return tt === INTL_TYPE || !!country || !!port;
}
function visaDoc(o) {
  const drv = String((o && o.driver) || '').trim(); if (!drv) return null;
  const start = String((o && o.start_date) || '').slice(0, 10);
  const need = /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : today();
  try {
    const rows = D.db.prepare("SELECT id, expiry, review FROM attachments WHERE entity='drivers' AND ref_code=? AND kind=? ORDER BY id DESC").all(drv, VISA_KIND);
    for (const r of rows) {
      if (String(r.review || '') !== 'معتمد') continue;
      const ex = String(r.expiry || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ex) || ex < need) continue;
      return r;
    }
  } catch (e) { return null; }
  return null;
}
function startCheck(o) {
  if (!isIntl(o)) return { ok: true, intl: false, why: [] };
  const v = visaDoc(o);
  if (v) return { ok: true, intl: true, doc: v.id, expiry: String(v.expiry || '').slice(0, 10), why: [] };
  return { ok: false, intl: true, why: [WHY.visa] };
}
function gate(o, c, opts) {
  const cc = c || require('./compute').computeAll();
  const d = o && o.driver ? cc.maps.drv.get(String(o.driver)) : null;
  const missing = [];
  if (!d) missing.push('driver');
  else {
    if (String(d.status || '').trim() === 'غير نشط') missing.push('account');
    const exp = String(d.license_exp || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exp) || exp < today()) missing.push('license');
    { const NG = require('./nidguard'); const nid = String(d.national_id || '').replace(/\s/g, ''); if (!/^\d{14}$/.test(nid) || (NG.isPh(d) && !NG.allowsPlaceholder())) missing.push('nid'); }   // 2026-12-09: الرقم المؤقت يعدّي على تيست بس
    if (!faceDoc(d)) missing.push('face');
  }
  if (opts && opts.start && isIntl(o) && !visaDoc(o)) missing.push('visa');
  return { ok: missing.length === 0, missing, why: missing.map((k) => WHY[k]), driver: d || null };
}
function assert(o, c) {
  const g = gate(o, c, { start: true });
  if (!g.ok) { const e = new Error('النقلة مش هتبدأ قبل التحقق: ' + g.why.join(' · ')); e.status = 400; e.gate = g; throw e; }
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
// وفيه أكواد = البوابة بتشتغل على السواقين دول بس (تجربة على سواق واحد من غير ما نقفل الباقي).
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
module.exports = { gate, assert, logStart, faceMatch, applies, cfg, TRIP_ACTIVE, WHY, isIntl, visaDoc, startCheck };
