'use strict';
// ============================================================================
// UJ-OPS-13 — التقارير التشغيلية: مصدر واحد لنسبة الالتزام بالمواعيد
// ----------------------------------------------------------------------------
// العيب: kpi.js كان بيحسب النسبة بنفسه (onTime() → ot.pct)، وبعدها سطر
//   `out.on_time_pct = legacy.on_time_pct.value` (kpi.js:212 قبل الإصلاح) كان بيغلب المحسوب
//   برقم kpis.js. فالرقم المعروض والتنبيهات من حساب، وتفصيل النسبة (on_time: ot) من حساب تاني.
// القرار (main، ٢ يناير ٢٠٢٧): kpi.js هو المصدر. kpis.js فاضل للسلسلة الزمنية (مقارنة الشهر السابق).
//
// node test/UJ-OPS-13-ONTIME-ONE-SOURCE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const K = require('../kpi');

let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'kpi.js'), 'utf8');

console.log('\n=== ١) الحساب نفسه: ٣ من ٤ في الميعاد = ٧٥٪');
// ستَب قراءة فقط: مفيش جداول، فالتقييم بيرجع للحقل المخزّن on_time
K.setDb({ db: { prepare: () => ({ get: () => null, all: () => [] }) }, getSettings: () => ({}), setSetting: () => {}, noTest: () => '' });
const rows = [
  { code: 'A', status: 'تم التسليم', on_time: 'نعم' },
  { code: 'B', status: 'تم التسليم', on_time: 'نعم' },
  { code: 'C', status: 'تم التسليم', on_time: 'نعم' },
  { code: 'D', status: 'تم التسليم', on_time: 'لا' },
  { code: 'E', status: 'تم التسليم', on_time: '' },   // من غير تقييم
];
const ot = K.onTime(rows);
ok(ot.delivered === 5 && ot.rated === 4, '٥ منفّذة · ٤ منها بتقييم', ot);
ok(ot.on_time === 3 && ot.late === 1, '٣ في الميعاد · ١ متأخرة', ot);
ok(ot.pct === 75, 'النسبة ٧٥٪ بالحرف', ot.pct);

console.log('\n=== ٢) الرقم القديم كان بيغلب المحسوب — قبل/بعد');
const LEGACY = 12.3;                       // مثال: رقم kpis.js لو اختلف
const before = LEGACY;                     // السطر القديم: out.on_time_pct = legacy.value
const after = ot.pct;                      // بعد الإصلاح: النسبة من onTime()
ok(before !== after, 'الحالتين مختلفتين (١٢.٣ مقابل ٧٥) — عشان الفرق يبان', { before, after });
ok(!/out\.on_time_pct\s*=\s*legacy\.on_time_pct\.value/.test(src), 'السطر اللي كان بيغلب المحسوب اتشال من kpi.js');
ok(/on_time_pct:\s*ot\.pct/.test(src), 'النسبة بقت من الحساب المحلي (on_time_pct: ot.pct)');

console.log('\n=== ٣) kpis.js فاضل للسلسلة الزمنية بس');
ok(/require\('\.\/kpis'\)/.test(src), 'kpi.js لسه بيقرا kpis.js (للمقارنة الشهرية)');
const seriesLine = (src.match(/series\.push\(\{[^}]*\}/) || [''])[0];
ok(/on_time:/.test(seriesLine), 'السلسلة الزمنية لسه بتاخد رقم الشهر من kpis.js', seriesLine.slice(0, 120));

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
