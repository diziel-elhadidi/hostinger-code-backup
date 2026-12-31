'use strict';
// ============================================================================
// problemsaging.js — DEF-195 (بند ١٢٦): تقرير أعمار المشاكل.
//   الشارة بتقول «فيه مشكلة». التقرير ده بيقول «قالعة من كام يوم · مستنية مين · نوعها».
//
// المصدر: نفس صفوف computeAll (مفيش SQL جديد ومفيش رقم محسوب هنا):
//   • النزاعات والحوادث (incidents) المفتوحة — العمر من compute.js (`age`)، والمستنى عليه المسؤول.
//   • العجز (shortages) اللي بانتظار القرار — مستني قرار الإدارة.
// ============================================================================

const OPEN_INCIDENT = (s) => !['تم الحل', 'مغلق بدون حل'].includes(String(s || '').trim());
const WAIT_SHORTAGE = 'بانتظار القرار';

function days(from, today) {
  if (!from) return null;
  const a = Date.parse(String(from).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(today).slice(0, 10) + 'T00:00:00Z');
  if (!isFinite(a) || !isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}

function rows(c, today) {
  const R = (c && c.R) || {}; const t = today || (c && c.today) || new Date().toISOString().slice(0, 10);
  const out = [];
  for (const x of R.incidents || []) {
    if (!OPEN_INCIDENT(x.status)) continue;
    out.push({
      kind: 'نزاع/حادثة', code: x.code, type: x.type || '', trip: x.operation || '',
      since: x.date || '', days: days(x.date, t),
      waiting_on: String(x.owner_name || '').trim() || 'مش مسند لحد',
      status: x.status || '', severity: x.severity || '',
    });
  }
  for (const x of R.shortages || []) {
    if (String(x.status || '').trim() !== WAIT_SHORTAGE) continue;
    out.push({
      kind: 'عجز', code: x.code, type: 'عجز كمية', trip: x.operation || '',
      since: x.date || '', days: days(x.date, t),
      waiting_on: 'قرار الإدارة',
      status: x.status || '', severity: '',
    });
  }
  out.sort((a, b) => (b.days == null ? -1 : b.days) - (a.days == null ? -1 : a.days) || String(a.code).localeCompare(String(b.code)));
  return out;
}

function summary(list) {
  const byType = {}; let oldest = null;
  for (const r of list || []) {
    byType[r.kind] = (byType[r.kind] || 0) + 1;
    if (r.days != null && (!oldest || r.days > oldest.days)) oldest = { code: r.code, days: r.days, kind: r.kind };
  }
  return { count: (list || []).length, by_type: byType, oldest };
}

function report(c, today) { const list = rows(c, today); return Object.assign({ rows: list }, summary(list)); }

module.exports = { rows, summary, report, days, OPEN_INCIDENT, WAIT_SHORTAGE };
