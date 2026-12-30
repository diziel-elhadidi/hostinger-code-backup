#!/usr/bin/env node
'use strict';
// بند 525 — تقرير بيانات تأمين الناقل: مين ناقصه رقم وثيقة أو شركة أو تاريخ سريان.
// قراءة فقط — مفيش أي كتابة على القاعدة.
//   node insure-policy-report.js            تقرير نصي
//   node insure-policy-report.js --json     نفس التقرير JSON
// شغّله على نفس بيئة النظام (نفس DATA_DIR) عشان يقرا القاعدة الصح.
const R = require('./insure').policyReport();

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(R, null, 2));
  process.exit(0);
}

const list = (a) => {
  const x = (a || []).map(String);
  return x.length ? x.slice(0, 40).join(' · ') + (x.length > 40 ? ' … +' + (x.length - 40) : '') : '—';
};
const L = [];
L.push('تقرير تأمين الناقل (بند 525) — ' + R.at);
L.push('مفتاح insure_policy_gate: ' + (R.gate ? 'مفتوح' : 'مقفول') + ' — المفتاح ده مابقاش بيلغي منع التحميل: من غير رقم وثيقة تأمين الناقل مفيش تحميل، حتى لو المفتاح مقفول (قرار محمد ٢٥ ديسمبر ٩:٠١ م). الاستثناء على النقلة نفسها بس: bol_override + سبب متسجّل + مصرّح له.');
L.push('');
L.push('العربيات: ' + R.trucks.total + ' شغالة · مكتملة ' + R.trucks.complete + ' · ناقصها رقم وثيقة ' + R.trucks.missing_policy.length + ' · ناقصها شركة ' + R.trucks.missing_company.length + ' · ناقصها تاريخ ' + R.trucks.missing_expiry.length);
L.push('  ناقصهم رقم الوثيقة: ' + list(R.trucks.missing_policy));
L.push('القاطرات: ' + R.trailers.total + ' شغالة · مكتملة ' + R.trailers.complete + ' · ناقصها رقم وثيقة ' + R.trailers.missing_policy.length + ' · ناقصها شركة ' + R.trailers.missing_company.length + ' · ناقصها تاريخ ' + R.trailers.missing_expiry.length);
L.push('  ناقصهم رقم الوثيقة: ' + list(R.trailers.missing_policy));
L.push('');
L.push('الإجمالي: ' + R.totals.units + ' وحدة · مكتملة ' + R.totals.complete + ' · ناقصها رقم وثيقة ' + R.totals.missing_policy + ' · ناقصها شركة ' + R.totals.missing_company);
if (R.trucks.error || R.trailers.error) L.push('', 'تحذير: ' + (R.trucks.error || R.trailers.error));
console.log(L.join('\n'));
