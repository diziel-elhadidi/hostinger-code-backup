'use strict';
// ============================================================================
// test/uj-ptn-7-partner-commission.test.js — UJ-PTN-7 (MERGE-REGRESSIONS-1222 · عمولة الشريك ٠)
//   العيب قبل الإصلاح: فلتر الخطة كان «حصة > ٠» بس، فالشريك التجاري (حصة ٠ وعمولة commission_pct)
//   كان بيتشال من الخطة ⇒ عمولته ما كانتش بتتحسب ولا بتتسجل ولا تتسحب.
//   الإصلاح (partners.js:122): الفلتر بقى «حصة > ٠ **أو** commission_pct > ٠»،
//   والعمولة (:128) = هامش الشهر × commission_pct.
//   التيست بيحمّل partners.js من PARTNERS_JS لو متحدد — كده تقدر تثبت إنه بيفشل على النسخة القديمة:
//     PARTNERS_JS=/tmp/partners-old.js node test/uj-ptn-7-partner-commission.test.js
//   node test/uj-ptn-7-partner-commission.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

const PARTNERS = [
  { code: 'PT-COMM', party: 'PR-COMM', status: 'نشط', share_now: 0, share_pct: 0, share_moved: 0, commission_pct: 0.05 },   // شريك تجاري: حصة صفر وعمولة ٥٪
  { code: 'PT-EQ', party: 'PR-EQ', status: 'نشط', share_now: 0.5, share_pct: 0.5, share_moved: 0, commission_pct: 0 },       // شريك حصة ٥٠٪
];
const OPS = [
  { code: 'OP-P1', client: 'PR-COMM', status: 'تم التسليم', start_date: '2026-12-10', margin: 10000, client_price: 12000, supplier_price: 2000, cinv: 12000 },
  { code: 'OP-P2', client: 'PR-EQ', status: 'تم التسليم', start_date: '2026-12-12', margin: 4000, client_price: 5000, supplier_price: 1000, cinv: 5000 },
];
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getRow: (t, code) => (t === 'partners' ? (PARTNERS.find((p) => p.code === code) || null) : null),
  getSettings: () => ({}), noTest: () => '', now: () => '2026-12-25T09:00:00Z', audit: () => {}, bump: () => {},
});
stub('../compute', { BASE: 'جنيه', computeAll: () => ({ R: { partners: PARTNERS, operations: OPS }, maps: {}, today: '2026-12-25' }), TEST_FLAG: () => false, curOf: (c) => String(c || 'جنيه') });
stub('../statements', { incomeStatement: () => ({ cur: 'جنيه', total_revenue: 17000, total_expenses: 0, net_profit: 17000, deferred_revenue: 0 }) });

const P = require(process.env.PARTNERS_JS || '../partners');
const plan = P.plan('2026-12', 'جنيه');
const rows = plan.rows || [];
const comm = rows.find((r) => r.partner === 'PT-COMM') || {};
const eq = rows.find((r) => r.partner === 'PT-EQ') || {};

ok(!!comm.partner, 'UJ-PTN-7: الشريك التجاري (حصة ٠ وعمولة ٥٪) دخل الخطة — كان بيتشال قبل الإصلاح', JSON.stringify(rows.map((r) => r.partner)));
same(comm.commission, 500, 'UJ-PTN-7: عمولته = هامش الشهر (١٠٠٠٠) × ٥٪ = ٥٠٠');
same(comm.amount, 0, 'UJ-PTN-7: مستحقه من الحصة = ٠ (حصته صفر — مفيش ربح حصة)');
same(comm.share_pct, 0, 'UJ-PTN-7: حصته في الخطة ٠ زي ما هي');
ok(!!eq.partner, 'UJ-PTN-7: شريك الحصة لسه في الخطة');
same(eq.amount, 8500, 'UJ-PTN-7: مستحق شريك الحصة = ٥٠٪ × ١٧٠٠٠ = ٨٥٠٠');
same(eq.commission, 0, 'UJ-PTN-7: شريك الحصة ملوش عمولة (٠)');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'UJ-PTN-7: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
