'use strict';
// بنود 419/411: تتبع منطقي مستقل عن db.js لمنطق بناء سطور الطباعة في bol.js (page2) ولمحاكاة
// إضافة special_terms لـ r (العرض اللي بيوصل العميل في portal.js).

function assert(cond, msg) { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else { console.log('OK:', msg); } }

function esc(s) { return String(s == null ? '' : s); }

function specialTermsLine(s) { return s.special_terms ? `شروط خاصة: ${esc(s.special_terms)}` : ''; }
function detClauseLine(s) {
  if (!s.det_clause) return '';
  const d = s.det_clause;
  return `أيام سماح ${d.free_load ?? '—'} / ${d.free_unload ?? '—'} — بعدها ${d.rate} لكل يوم، يتحملها ${d.bearer || '—'}`;
}

assert(specialTermsLine({ special_terms: 'ممنوع التفريغ بعد ٦ م' }) === 'شروط خاصة: ممنوع التفريغ بعد ٦ م', 'شروط خاصة موجودة — بتتطبع');
assert(specialTermsLine({ special_terms: null }) === '', 'مفيش شروط خاصة — سطر فاضي (مفيش طباعة)');
assert(specialTermsLine({ special_terms: '' }) === '', 'شروط خاصة فاضية (مسافات) — سطر فاضي');

assert(detClauseLine({ det_clause: { free_load: 1, free_unload: 2, rate: 500, bearer: 'العميل' } }) === 'أيام سماح 1 / 2 — بعدها 500 لكل يوم، يتحملها العميل', 'بند عطلة كامل — بيتطبع بكل تفاصيله');
assert(detClauseLine({ det_clause: null }) === '', 'مفيش سعر عطلة متحدد (det_rate فاضي) — مفيش طباعة أصلًا');

// محاكاة بناء snap.det_clause من trip (نفس شرط bol.js: det_rate > 0)
function buildDetClause(trip) { return (trip.det_rate != null && +trip.det_rate > 0) ? { on: trip.det_on || null, free_load: trip.det_free_load != null ? +trip.det_free_load : null, free_unload: trip.det_free_unload != null ? +trip.det_free_unload : null, rate: +trip.det_rate, bearer: trip.det_bearer || null } : null; }

assert(buildDetClause({ det_rate: 500, det_bearer: 'العميل', det_free_load: 1, det_free_unload: 2, det_on: 'التحميل والتعتيق' }).rate === 500, 'det_rate موجب — snap.det_clause يتبني');
assert(buildDetClause({ det_rate: 0 }) === null, 'det_rate صفر — snap.det_clause يفضل null (مفيش قرار سعر لسه)');
assert(buildDetClause({ det_rate: null }) === null, 'det_rate فاضي — snap.det_clause يفضل null');

if (process.exitCode) { console.error('TRACE FAILED'); } else { console.log('TRACE OK — كل الحالات طابقت المتوقع'); }
