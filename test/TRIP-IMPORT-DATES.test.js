'use strict';
// ============================================================================
// test/TRIP-IMPORT-DATES.test.js — البند: TRIP-IMPORT-DATES
//   الشرط: الاستيراد بيسجّل تاريخ التحميل (start_date) وتاريخ التسليم (delivery_date) كمرحلتين
//   تقريبيتين (approx=1) — من غير ساعة مخترعة (اليوم بس)، وأي صيغة تاريخ غلط بتتسيب فاضية
//   مش تتخمّن.
//   الفحص على stages.importDates (نفس الدالة اللي بيستخدمها مسار /api/<entity>/import).
//   node test/TRIP-IMPORT-DATES.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('impdates');
const T = H.harness('TRIP-IMPORT-DATES');

B.ins('operations', { code: 'OP-ID', client: 'CD-ID', status: 'جاري التنفيذ', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه' });

const S = require('../stages');
const row = { start_date: '2026-12-29', delivery_date: '2027-01-03' };
const n = S.importDates('OP-ID', row, 'importer');
const rows = B.D.db.prepare('SELECT stage,event_at,approx,reason FROM op_stage_events WHERE op=? ORDER BY stage').all('OP-ID');
const byStage = {};
for (const r of rows) byStage[+r.stage] = r;

T.ok(!!byStage[8], 'TRIP-IMPORT-DATES: تاريخ التحميل اتسجل كمرحلة «تم التحميل» (٨)', JSON.stringify(rows.map((r) => r.stage)));
T.ok(byStage[8] && String(byStage[8].event_at).slice(0, 10) === '2026-12-29', 'TRIP-IMPORT-DATES: يوم التحميل = start_date', byStage[8] && byStage[8].event_at);
T.ok(!!byStage[13], 'TRIP-IMPORT-DATES: تاريخ التسليم اتسجل كمرحلة «تم التسليم» (١٣)', JSON.stringify(rows.map((r) => r.stage)));
T.ok(byStage[13] && String(byStage[13].event_at).slice(0, 10) === '2027-01-03', 'TRIP-IMPORT-DATES: يوم التسليم = delivery_date', byStage[13] && byStage[13].event_at);
T.ok(byStage[8] && byStage[8].approx === 1 && byStage[13] && byStage[13].approx === 1, 'TRIP-IMPORT-DATES: الاتنين معلّمين تقريبي (approx=1)', JSON.stringify({ a: byStage[8] && byStage[8].approx, b: byStage[13] && byStage[13].approx }));
const invented = rows.filter((r) => /\d{2}:\d{2}/.test(String(r.event_at)) && !/T00:00/.test(String(r.event_at))).length;
T.ok(invented === 0, 'TRIP-IMPORT-DATES: مفيش ساعة مخترعة على المراحل المستوردة', String(invented));
T.ok(n === 2, 'TRIP-IMPORT-DATES: عدد المراحل المسجلة = ٢ (تحميل + تسليم)', String(n));

// صيغة تاريخ غلط أو نص مش تاريخ: مفيش تخمين
B.ins('operations', { code: 'OP-ID2', client: 'CD-ID', status: 'جاري التنفيذ', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه' });
const n2 = S.importDates('OP-ID2', { start_date: 'أول الشهر', delivery_date: '2027-13-45' }, 'importer');
const rows2 = B.D.db.prepare('SELECT stage FROM op_stage_events WHERE op=?').all('OP-ID2');
T.ok(n2 === 0 && rows2.length === 0, 'TRIP-IMPORT-DATES: تاريخ غير صالح مايتخمّنش (صفر مراحل)', String(n2) + ' ' + JSON.stringify(rows2));
T.done();
