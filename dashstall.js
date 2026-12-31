'use strict';
// PROJ-STALL-ALERT (2026-12-25): تنبيه فوري لأي بند في لوحة الموقف وقف أو موعده فات.
//   المشكلة قبل الملف ده: dash_items فيه status («موقوف على طرف خارجي» · «موقوف على قرار محمد») وdue_date،
//   ومفيش أي حاجة في الشجرة بتنبّه عليهم — البند يقف شهور وموعده يعدّي ومحدش يعرف غير لو فتح الشاشة.
//   الحل:
//   ١) لحظة التغيير: لما حالة البند تتحول لـ«موقوف …» من شاشة اللوحة، التنبيه بيروح فورًا للإدارة وغرفة العمليات.
//   ٢) موعد فات: فحص يومي (nightly) لكل بند موعده عدّى وحالته مش «خلص» — تنبيه واحد لكل بند/موعد.
//   مفيش تكرار: كل تنبيه بيتسجّل في dash_stall_alerts بمفتاح (code, reason, bucket)، وsent_at فاضي = لسه ماوصلش.
//   الفشل مش بيتبلع: لو الإرسال فشل، الصف بيفضل sent_at NULL والشاشة بتاخد warning صريح، والفحص اليومي بيعيد.
const D = require('./db');

// schema-exempt: الموديول بيعمل CREATE TABLE IF NOT EXISTS عند التحميل نفسه (top-level)، فمفيش قاعدة شغالة من غيره
D.db.exec(`CREATE TABLE IF NOT EXISTS dash_stall_alerts (
  code TEXT NOT NULL, reason TEXT NOT NULL, bucket TEXT NOT NULL, sent_at TEXT, tried_at TEXT, last_error TEXT,
  PRIMARY KEY (code, reason, bucket))`);

const STALL_PREFIX = 'موقوف';
const DONE = 'خلص';
const isStall = (s) => String(s == null ? '' : s).trim().startsWith(STALL_PREFIX);
const isDone = (s) => String(s == null ? '' : s).trim() === DONE;

// مين ياخد التنبيه: الإدارة + غرفة العمليات. مفيش مستخدمين ⇒ التنبيه بيفضل معلّق (مش بنقول اتبعت)
function recipients() { try { return require('./notify').staffExact(['admin', 'executive', 'operations']) || []; } catch (e) { return []; } }

function sendOnce(code, reason, bucket, title, body) {
  const row = D.db.prepare('SELECT sent_at FROM dash_stall_alerts WHERE code=? AND reason=? AND bucket=?').get(code, reason, bucket);
  if (row && row.sent_at) return { ok: true, already: true };
  const ids = recipients();
  let err = null;
  if (!ids.length) err = 'مفيش مستخدمين للتنبيه (admin/executive/operations)';
  else {
    try { require('./notify').notify(ids, { title, body, tag: 'dash-stall-' + code, kind: 'dash', ref_type: 'dash_item' }); }
    catch (e) { err = String((e && e.message) || e).slice(0, 300); }
  }
  const now = new Date().toISOString();
  D.db.prepare('INSERT INTO dash_stall_alerts(code,reason,bucket,sent_at,tried_at,last_error) VALUES(?,?,?,?,?,?) ON CONFLICT(code,reason,bucket) DO UPDATE SET sent_at=excluded.sent_at, tried_at=excluded.tried_at, last_error=excluded.last_error')
    .run(code, reason, bucket, err ? null : now, now, err);
  return err ? { ok: false, error: err, to: ids.length } : { ok: true, to: ids.length };
}

// بعد أي تعديل من الشاشة: الحالة اتحولت لـ«موقوف» ⇒ تنبيه فوري. bucket = الحالة نفسها، فلو رجع اتحول
// لنفس حالة الوقف تاني مش هيتبعت تنبيه مكرر، ولو حالته اتغيّرت لوقف تاني (طرف خارجي ← قرار محمد) بيتبعت.
function onStatusChange(before, after, actor) {
  const b = (before && before.status) || '', a = (after && after.status) || b;
  if (!isStall(a)) return null;
  if (isStall(b) && String(b).trim() === String(a).trim()) return null;   // نفس حالة الوقف (تعديل دليل/مالك) = مفيش تنبيه مكرر
  const code = String((after && after.code) || (before && before.code) || '').slice(0, 40);
  if (!code) return null;
  const title = 'بند وقف في لوحة الموقف: ' + code;
  const body = `«${String((after && after.title) || (before && before.title) || '').slice(0, 120)}» — الحالة بقت «${a}»` +
    (String(actor || '') ? ' · سجّلها ' + String(actor).slice(0, 60) : '');
  const r = sendOnce(code, 'stall', a, title, body);
  return Object.assign({ code, status: a }, r);
}

// فحص المواعيد: بند موعده عدّى وحالته مش «خلص» ⇒ تنبيه. بيرجع كمان اللي لسه معلّق من قبل.
function dueScan(today) {
  const day = String(today || require('./dzday').today()).slice(0, 10);
  let rows;
  try { rows = D.db.prepare("SELECT code,title,status,due_date FROM dash_items WHERE due_date IS NOT NULL AND due_date<>'' AND substr(due_date,1,10) < ? AND status <> ?").all(day, DONE); }
  catch (e) { return { ok: false, error: 'قراءة بنود اللوحة فشلت: ' + String((e && e.message) || e).slice(0, 200), sent: 0, pending: 0, rows: [] }; }
  const out = [];
  for (const r of rows) {
    const due = String(r.due_date).slice(0, 10);
    const days = Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(due + 'T00:00:00Z')) / 86400000);
    const res = sendOnce(r.code, 'due', due, 'موعد فات في لوحة الموقف: ' + r.code,
      `«${String(r.title || '').slice(0, 120)}» — الموعد ${due} (متأخر ${days} يوم) · الحالة «${r.status}»`);
    out.push(Object.assign({ code: r.code, due_date: due, days, status: r.status }, res));
  }
  // إعادة المحاولة للمعلّق: أي تنبيه فشل قبل كده بيتحاول تاني في نفس الفحص
  const pending = D.db.prepare("SELECT code,reason,bucket FROM dash_stall_alerts WHERE sent_at IS NULL AND reason<>'due'").all();
  for (const p of pending) sendOnce(p.code, p.reason, p.bucket, 'بند وقف في لوحة الموقف: ' + p.code, 'تنبيه معلّق من قبل — الحالة «' + p.bucket + '»');
  return { ok: true, sent: out.filter((x) => x.ok && !x.already).length, pending: out.filter((x) => !x.ok).length, rows: out };
}

function scan(today) { return dueScan(today); }

module.exports = { isStall, isDone, onStatusChange, dueScan, scan, recipients };
