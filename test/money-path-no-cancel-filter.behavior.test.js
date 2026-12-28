'use strict';
// test/money-path-no-cancel-filter.behavior.test.js — MONEY-PATH-NO-CANCEL-FILTER (تيست سلوكي)
// بيقيس **قيمة بيرجّعها الكود لصاحب القرار**: إيراد تحليل الأسعار والأرباح (analysis.build().deals[].revenue).
// الأب 659e3ae5: live = R.operations.filter(o => o._due && !o._fx && ...) بلا فلتر حالة ⇒ النقلة الملغاة بتتحسب إيراد.
// الإصلاح c228b0e3: الملغاة مستبعدة. المتوقع 10000 مش 60000.
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };

const base = (code, status, cp) => ({ code, status, _due: true, _fx: false, client_price: cp, supplier_price: cp / 2, margin: cp / 2, margin_pct: 1, deal: 'مباشر', crem: 0, samt: 0, _others: 0, camt: 0, start_date: '2026-12-20' });
const OPS = [base('OP-1', 'تم التسليم', 10000), base('OP-2', 'ملغاة', 50000)];

const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const round2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
stub('../compute', { computeAll: () => ({ R: { operations: OPS, offers: [] }, S: {} }), N, round2 });
stub('../meta', { DEALS: ['مباشر'], BASE_CUR: 'جنيه', quoteMarkup: () => 0.2 });
stub('../db', { getSettings: () => ({}), db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }) }, now: () => '2026-12-27T00:00:00Z', noTest: () => '' });
stub('../quotes', { responseStats: () => null });

const A = require('../analysis');
const out = A.build();
const deal = (out.deals || [])[0] || {};
ok(deal.revenue === 10000, '١) الإيراد ١٠٬٠٠٠ مش ٦٠٬٠٠٠ (النقلة الملغاة مستبعدة)', { revenue: deal.revenue });
ok(deal.trips === 1, '٢) عدّاد النقلات ١ مش ٢', { trips: deal.trips });
ok(deal.cost === 5000, '٣) التكلفة ٥٬٠٠٠ مش ٣٠٬٠٠٠', { cost: deal.cost });
const codes = (out.trips || []).map((t) => t.code);
ok(codes.indexOf('OP-2') === -1, '٤) النقلة الملغاة مش في قايمة النقلات', codes);

console.log(`\n${pass} نجح · ${fail} فشل`);
process.exit(fail ? 1 : 0);
