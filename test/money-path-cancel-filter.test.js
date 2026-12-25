'use strict';
// ============================================================================
// MONEY-PATH-NO-CANCEL-FILTER — تقارير الفلوس بتجمع بلا فلتر الملغاة (الشيت: متضخم ٣٢٢٬٢٥٠ ج)
//   اللي بيتحقق هنا: تقرير مصادر الطلبات (srcreport.build) بيستثني النقلة الملغاة من العدّ
//   **ومن مبلغ الفلوس** — فمفيش تضخم من الملغى.
//   node test/money-path-cancel-filter.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => ({}), noTest: () => '', isTestEnv: () => false, now: () => '2026-12-25T09:00:00Z',
});
stub('../compute', { TEST_FLAG: () => false });

const comp = { R: { offers: [], operations: [
  { code: 'OP-A', status: 'تم التسليم', channel: 'الموقع', client_price: 1000 },
  { code: 'OP-B', status: 'تم التسليم', channel: 'الموقع', client_price: 250 },
  { code: 'OP-V', status: 'ملغاة', channel: 'الموقع', client_price: 322250 },   // الملغاة اللي كانت بتضخّم الرقم
] } };

const SR = require('../srcreport');
const d = SR.build(comp, null);
const rows = (d.rows || d.by || d.channels || []);
const money = rows.reduce((a, r) => a + (+r.money || 0), 0);
const ops = rows.reduce((a, r) => a + (+r.ops || 0), 0);

ok(rows.length > 0, 'MONEY-PATH-NO-CANCEL-FILTER: التقرير بيرجّع صفوف', JSON.stringify(d).slice(0, 160));
same(money, 1250, 'MONEY-PATH-NO-CANCEL-FILTER: الفلوس ١٢٥٠ بس (النقلة الملغاة ٣٢٢٢٥٠ مش داخلة)');
same(ops, 2, 'MONEY-PATH-NO-CANCEL-FILTER: عدّ النقلات ٢ (الملغاة مش متعدّدة)');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'MONEY-PATH-NO-CANCEL-FILTER: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
