'use strict';
// retentionrules.test.js — اختبار قواعد الاحتفاظ الناقصة (بند ٤٩٠)
// node retentionrules.test.js  (مفيش قاعدة بيانات ولا مكتبات)
const assert = require('assert');
const R = require('../retentionrules');

let pass = 0, fail = 0; const failures = [];
function t(name, fn) { try { fn(); pass += 1; } catch (e) { fail += 1; failures.push(name + ' :: ' + (e && e.message ? e.message : String(e))); } }

const NOW = '2026-12-17T12:00:00Z';

// ١. نقاط التتبع: ٩٠ يوم
t('track_points: ١٠٠ يوم = مستحق', function () {
  const rows = [{ id: 1, trip_closed_at: '2026-09-08T00:00:00Z' }];
  assert.strictEqual(R.dueList('track_points', rows, NOW).length, 1);
});
t('track_points: ٨٠ يوم = مش مستحق', function () {
  const rows = [{ id: 2, trip_closed_at: '2026-09-28T00:00:00Z' }];
  assert.strictEqual(R.dueList('track_points', rows, NOW).length, 0);
});

// ٢. صور إثبات التسليم: سنتان
t('pod_photos: ٣ سنين = مستحق', function () {
  const rows = [{ id: 3, delivered_at: '2023-11-01T00:00:00Z' }];
  assert.strictEqual(R.dueList('pod_photos', rows, NOW).length, 1);
});
t('pod_photos: سنة = مش مستحق', function () {
  const rows = [{ id: 4, delivered_at: '2025-12-01T00:00:00Z' }];
  assert.strictEqual(R.dueList('pod_photos', rows, NOW).length, 0);
});

// ٣. سجلات الدخول: ١٢ شهر
t('audit_log: ١٣ شهر = مستحق', function () {
  const rows = [{ id: 5, at: '2025-11-01T00:00:00Z' }];
  assert.strictEqual(R.dueList('audit_log', rows, NOW).length, 1);
});
t('audit_log: ٦ شهور = مش مستحق', function () {
  const rows = [{ id: 6, at: '2026-06-01T00:00:00Z' }];
  assert.strictEqual(R.dueList('audit_log', rows, NOW).length, 0);
});

// ٤. سجل الموافقة: ٣ سنين بعد إغلاق الحساب
t('legal_accept: ٤ سنين بعد الإغلاق = مستحق', function () {
  const rows = [{ id: 7, account_closed_at: '2022-06-01T00:00:00Z' }];
  assert.strictEqual(R.dueList('legal_accept', rows, NOW).length, 1);
});
t('legal_accept: سنة بعد الإغلاق = مش مستحق', function () {
  const rows = [{ id: 8, account_closed_at: '2025-06-01T00:00:00Z' }];
  assert.strictEqual(R.dueList('legal_accept', rows, NOW).length, 0);
});

// ٥. صف من غير مرساة ميتمحوش أبداً بالغلط
t('صف من غير مرساة = مش مستحق', function () {
  const rows = [{ id: 9 }, { id: 10, trip_closed_at: null }];
  assert.strictEqual(R.dueList('track_points', rows, NOW).length, 0);
});

// ٦. قاعدة غير معروفة = خطأ واضح
t('قاعدة غير معروفة = خطأ', function () {
  assert.throws(function () { R.dueList('nope', [], NOW); }, /قاعدة غير معروفة/);
});

// ٧. الملخص بيرجع الأربع قواعد
t('plan: بيرجع ٤ قواعد بعدد المستحق', function () {
  const p = R.plan({ track_points: [{ id: 1, trip_closed_at: '2026-01-01T00:00:00Z' }], audit_log: [], pod_photos: [], legal_accept: [] }, NOW);
  assert.strictEqual(Object.keys(p).length, 4);
  assert.strictEqual(p.track_points.due, 1);
  assert.strictEqual(p.audit_log.due, 0);
  assert.ok(p.track_points.cutoff.startsWith('2026-09-18'));
});

// ٨. الحدود: بالظبط عند الحد = مستحق (<=)
t('cutoff: عند الحد بالظبط = مستحق', function () {
  const cut = R.cutoff('track_points', NOW);          // 2026-09-18T12:00:00Z
  const rows = [{ id: 11, trip_closed_at: cut }];
  assert.strictEqual(R.dueList('track_points', rows, NOW).length, 1);
});

console.log(pass + ' pass · ' + fail + ' fail');
if (fail) { failures.forEach(function (f) { console.log('FAIL: ' + f); }); process.exit(1); }
