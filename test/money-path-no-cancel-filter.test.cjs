'use strict';
// ============================================================================
// test/money-path-no-cancel-filter.test.cjs — MONEY-PATH-NO-CANCEL-FILTER (مسار الفلوس)
//   العيب: تحليل الأسعار والأرباح (analysis.js) كان بيجمع client_price لكل نقلة «مستحقة»
//   بلا فلتر حالة، فالنقلة الملغاة كانت بتتحسب إيراد وربح (متضخّم ٣٢٢٬٢٥٠ ج على برود).
//   الإصلاح: c228b0e3 (liveTrips بتستبعد الملغاة عبر opsfilter). الدليل: على 659e3ae5 بيفشل.
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };
stub('../db', { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T00:00:00Z' });

let A = null, err = null;
try { A = require('../analysis'); } catch (e) { err = e; }
ok(!!A && typeof A.liveTrips === 'function', 'MONEY-PATH-NO-CANCEL-FILTER: liveTrips موجودة في analysis', err && err.message);

const trip = (code, status, cp) => ({ code, status, client_price: cp, supplier_price: cp / 2, _due: true, _fx: false });
const rows = [trip('OP-1', 'تم التسليم', 10000), trip('OP-2', 'ملغاة', 50000), trip('OP-3', 'مقفلة مالياً', 20000)];
let live = [];
try { live = A.liveTrips(rows) || []; } catch (e) { live = []; }
ok(live.length === 2, 'MONEY-PATH-NO-CANCEL-FILTER: النقلة الملغاة اتشالت من الإيراد', live.length);
ok(!live.some((o) => o.code === 'OP-2'), 'MONEY-PATH-NO-CANCEL-FILTER: OP-2 الملغاة مش موجودة في الإيراد', live.map((o) => o.code));
const rev = live.reduce((a, o) => a + o.client_price, 0);
ok(rev === 30000, 'MONEY-PATH-NO-CANCEL-FILTER: الإيراد ٣٠٬٠٠٠ مش ٨٠٬٠٠٠ (الفرق = النقلة الملغاة)', rev);

// نقلة من غير سعر أو بلا استحقاق مش إيراد برضه
const mixed = [trip('OP-4', 'تم التسليم', 5000), { code: 'OP-5', status: 'تم التسليم', client_price: null, supplier_price: 100, _due: true, _fx: false }, { code: 'OP-6', status: 'تم التسليم', client_price: 7000, supplier_price: 3000, _due: false, _fx: false }];
const l2 = A.liveTrips(mixed);
ok(l2.length === 1 && l2[0].code === 'OP-4', 'MONEY-PATH-NO-CANCEL-FILTER: من غير سعر أو مش مستحقة مش داخلة الإيراد', l2.map((o) => o.code));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
