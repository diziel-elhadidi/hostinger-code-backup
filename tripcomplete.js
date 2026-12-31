'use strict';
// tripcomplete.js — حارس «النقلة لازم تكون كاملة» (قرار محمد ٣١ ديسمبر ٢٠٢٦، عبر main).
//   «النقلة لازم يكون ليها: مالك/عربية · سواق · عميل · وموافقة أدمن — على الأقل.»
// الجديد يترفض بكود TRIP_INCOMPLETE ومعه أسماء الناقص. القديم يعدّي بتحذير مسجّل (TRIP-INCOMPLETE-MODE)
// — نفس فكرة SPLIT-BELOW-SUPPLIER: تنبيه + صف تدقيق، والحفظ بيكمّل. القاعدة: ميتقفلش الأسطول على بيانات قديمة.
const D = require('./db');

// ٣١ ديسمبر ٢٠٢٦ (أمر main): شرط «موافقة الأدمن» مربوط **بتاريخ** مش بعمود.
// النقلة اللي اتعملت قبل التاريخ ده مش مطالبة بـapproved_by (مفيش backfill بيانات)،
// والجديدة بعده مطالبة. التاريخ ثابت هنا ومحمد يقدر يغيّره.
const APPROVAL_REQUIRED_FROM = '2026-12-31';

// ٣١ ديسمبر ٢٠٢٦ (قرار محمد — البوابة بقت **ستة** شروط):
//   مالك/عربية · سواق · عميل · موافقة أدمن · حمولة (نوع + وزن) · مواعيد التحميل والتفريغ.
// «تعتيق» مش معناه عطلة موجودة — معناه المواعيد متسجلة فالعطلة تتحسب حتى لو النتيجة صفر.
const FIELDS = [
  { key: 'owner', cols: ['supplier', 'truck'], label: 'مالك/عربية' },
  { key: 'driver', cols: ['driver'], label: 'سواق' },
  { key: 'client', cols: ['client'], label: 'عميل' },
  { key: 'approval', cols: ['approved_by', 'approved_at'], label: 'موافقة أدمن' },
  { key: 'cargo', cols: ['cargo', 'cargo_type'], label: 'حمولة (نوعها)', and: ['tons', 'qty', 'qty_plan'], andLabel: 'وزنها' },
  { key: 'dates', cols: ['start_date'], and: ['delivery_date'], label: 'مواعيد التحميل والتفريغ' },
];

function needsApproval(o) {
  const c = String((o && (o.created_at || o.createdAt)) || '').slice(0, 10);
  if (!c) return false;            // نقلة قديمة بلا تاريخ إنشاء = مش مطالبة
  return c >= APPROVAL_REQUIRED_FROM;
}

function missingOf(o) {
  const row = o || {};
  const miss = [];
  for (const f of FIELDS) {
    if (f.key === 'approval' && !needsApproval(row)) continue;
    const has = f.cols.some((c) => String(row[c] == null ? '' : row[c]).trim() !== '');
    const hasAnd = !f.and || f.and.some((c) => String(row[c] == null ? '' : row[c]).trim() !== '' && +row[c] !== 0);
    if (!has || !hasAnd) miss.push({ key: f.key, label: has && f.and ? f.label + ' · ' + (f.andLabel || f.and.join('/')) : f.label });
  }
  return miss;
}

function codeOf(miss) { return 'TRIP_INCOMPLETE'; }

// مسار الإنشاء (واللي بيشيل شرط من نقلة موجودة): رفض.
function assertComplete(o, ctx) {
  const miss = missingOf(o);
  if (!miss.length) return { ok: true };
  const names = miss.map((m) => m.label).join(' · ');
  const e = new Error('النقلة ناقصة: ' + names + ' — النقلة ماتتحفظش ناقصة (' + String((ctx && ctx.where) || 'create') + ')');
  e.status = 400; e.code = codeOf(miss); e.missing = miss.map((m) => m.key);
  try { D.audit('system', 'trip_incomplete_blocked', 'operations', String((o && o.code) || (ctx && ctx.code) || ''), { missing: e.missing, where: (ctx && ctx.where) || 'create' }); } catch (x) { }
  throw e;
}

// النقلات القديمة: تحذير مسجّل ومابيمنعش.
function warnOnly(o, ctx) {
  const miss = missingOf(o);
  if (!miss.length) return null;
  const w = { code: 'TRIP-INCOMPLETE-MODE', missing: miss.map((m) => m.key), labels: miss.map((m) => m.label), op: String((o && o.code) || ''), where: String((ctx && ctx.where) || 'legacy') };
  try { D.audit('system', 'trip_incomplete_legacy', 'operations', w.op, w); } catch (x) { }
  return w;
}

module.exports = { FIELDS, missingOf, assertComplete, warnOnly, needsApproval, APPROVAL_REQUIRED_FROM, CODE: 'TRIP_INCOMPLETE' };
