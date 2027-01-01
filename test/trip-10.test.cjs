'use strict';
// ============================================================================
// test/trip-10.test.cjs — TRIP-10: المكتب يسجّل «تحرك للتسليم» (مرحلة ١٠) + تواريخ الكشوف في الاستيراد
//   العيب: بوابة العهدة في الشاشة بتبعت مرحلة ١٠ والسيرفر كان بيرفضها «مرحلة غير صالحة»،
//   ومرحلة ١٠ ما كانتش بتحرّك حالة النقلة، وتاريخ التسليم في الكشف المستورد ما كانش بيتسجل.
//   الإصلاح: 6d3c56d. الدليل: على 5981c1a3 بيفشل، على 6d3c56d بيعدي.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const stmt = { get: () => null, all: () => [], run: () => ({}) };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db: { prepare: () => stmt, exec: () => {} }, update: () => {}, bump: () => {}, audit: () => {}, noTest: () => '', getSettings: () => ({}), setSetting: () => {} } };

let S = null, err = null;
try { S = require('../stages'); } catch (e) { err = e; }
ok(!!S, 'TRIP-10: موديول المراحل بيتحمّل', err && err.message);
ok(S && Array.isArray(S.OFFICE_STAGES) && S.OFFICE_STAGES.includes(10), 'TRIP-10: مرحلة ١٠ (تحرك للتسليم) مسموحة للمكتب', S && S.OFFICE_STAGES);
ok(S && S.OFFICE_STAGES.includes(9), 'TRIP-10: مرحلة ٩ (العهدة) لسه مسموحة — مفيش تراجع', S && S.OFFICE_STAGES);
ok(S && S.STATUS_OF && S.STATUS_OF[10], 'TRIP-10: مرحلة ١٠ بتحرّك حالة النقلة (مش بتفضل «تم التحميل»)', S && S.STATUS_OF && S.STATUS_OF[10]);
ok(S && typeof S.importDates === 'function', 'TRIP-10: importDates موجودة لتواريخ الكشوف', S && typeof S.importDates);
ok(S && typeof S.rec === 'function' && typeof S.has === 'function', 'TRIP-10: rec/has موجودين (تسجيل المرحلة والتحقق منها)', S && Object.keys(S).length);

// الاستيراد بيرجّع صفر لما مفيش تاريخ — مفيش تخمين
let n = null, e2 = null;
try { n = S && S.importDates('OP-X', {}); } catch (e) { e2 = e; }
ok(!e2 && n === 0, 'TRIP-10: استيراد من غير تاريخ تسليم ⇒ مفيش تسجيل (مفيش تخمين)', e2 && String(e2.message).slice(0, 120));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
