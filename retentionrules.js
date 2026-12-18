'use strict';
// retentionrules.js — قواعد الاحتفاظ الناقصة في retention.js (بند ٤٩٠)
// المدد دي هي المنشورة في سياسة الخصوصية (قسم ٩) ومش منفذة في الكود.
// موديول مستقل بحقن تبعيات: مفيش قاعدة بيانات ولا سيرفر. بياخد الصفوف ويرجّع المستحق.
// اللي موجود بالفعل في retention.js: حساب ٣٠ يوم · مستندات تحقق ١٢ شهر · مراسلات ٢٤ شهر ·
// طلبات ناقصة ٩٠ يوم · صفوف persons الميتة. اللي هنا بيكمّل الناقص بس.

const DAY = 86400000;

// كل قاعدة: المدة + اسم العمود اللي بيتقاس منه + اسم الجدول + عمود الحذف
const RULES = {
  track_points: { table: 'track_points', anchor: 'trip_closed_at', days: 90, label: 'نقاط تتبع الموقع — ٩٠ يوم بعد إغلاق الرحلة' },
  pod_photos: { table: 'attachments', anchor: 'delivered_at', months: 24, label: 'صور إثبات التسليم — سنتان من التسليم' },
  audit_log: { table: 'audit', anchor: 'at', months: 12, label: 'سجلات الدخول والأعطال — ١٢ شهر' },
  legal_accept: { table: 'legal_accept', anchor: 'account_closed_at', months: 36, label: 'سجل الموافقة — ٣ سنين بعد إغلاق الحساب' }
};

function toDate(v) {
  if (v instanceof Date) return new Date(v.getTime());
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error('تاريخ غير صالح: ' + v);
  return d;
}

function addMonths(date, months) {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, dim));
  return d;
}

// آخر لحظة مسموح بالاحتفاظ بها: أي صف أقدم من كده يبقى مستحق
function cutoff(ruleKey, nowISO) {
  const r = RULES[ruleKey];
  if (!r) throw new Error('قاعدة غير معروفة: ' + ruleKey);
  const now = toDate(nowISO || new Date().toISOString());
  if (r.days) return new Date(now.getTime() - r.days * DAY).toISOString();
  if (r.months) return addMonths(now, -r.months).toISOString();
  throw new Error('مدة غير محددة في القاعدة: ' + ruleKey);
}

// الصفوف المستحقة من قايمة صفوف (كل صف فيه عمود المرساة)
function dueList(ruleKey, rows, nowISO) {
  const r = RULES[ruleKey];
  if (!r) throw new Error('قاعدة غير معروفة: ' + ruleKey);
  const cut = toDate(cutoff(ruleKey, nowISO));
  const out = [];
  (rows || []).forEach(function (row) {
    const raw = row && row[r.anchor];
    if (!raw) return;                       // مفيش مرساة = مفيش قرار محو
    const d = toDate(raw);
    if (d.getTime() <= cut.getTime()) out.push(row);
  });
  return out;
}

// ملخص للجدولة: كل قاعدة وكام صف مستحق
function plan(rowsByRule, nowISO) {
  const out = {};
  Object.keys(RULES).forEach(function (k) {
    const rows = (rowsByRule && rowsByRule[k]) || [];
    out[k] = { label: RULES[k].label, table: RULES[k].table, cutoff: cutoff(k, nowISO), due: dueList(k, rows, nowISO).length };
  });
  return out;
}

module.exports = { RULES: RULES, cutoff: cutoff, dueList: dueList, plan: plan };
