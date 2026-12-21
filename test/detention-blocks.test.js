'use strict';
// ============================================================================
// عطلة: بلوك ٦ ساعات — فرش ٥٠٠ · براد ٧٥٠ (قرار محمد ٢١ ديسمبر)
//   node test/detention-blocks.test.js
// ============================================================================
const { demurrageOf } = require('../pricing');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const rule = (id, amount, truck) => ({ id, label: id, match: 'محلي', truck: truck || '', free_load_h: 6, free_unload_h: 6, free_days: 0, amount, currency: 'EGP', unit: 'block6' });
const cfgFor = (r) => ({ demurrage: { on: true, rules: [r] } });
const T0 = '2026-12-01T00:00:00Z';
const at = (h) => new Date(Date.parse(T0) + h * 3600e3).toISOString();

const cases = [[5, 0], [6, 0], [7, 0], [23, 2], [24, 2], [30, 3]];
for (const [h, blocks] of cases) {
  const flat = demurrageOf(cfgFor(rule('local', 500)), { from: 'محلي', load_at: T0, unload_at: at(h) });
  const reefer = demurrageOf(cfgFor(rule('local_reefer', 750, 'براد')), { from: 'محلي', load_at: T0, unload_at: at(h) });
  ok(flat.units === blocks, `فرش ${h}س → ${blocks} بلوك`, String(flat.units));
  ok(flat.amount === blocks * 500, `فرش ${h}س → ${blocks * 500} ج`, String(flat.amount));
  ok(reefer.units === blocks, `براد ${h}س → ${blocks} بلوك`, String(reefer.units));
  ok(reefer.amount === blocks * 750, `براد ${h}س → ${blocks * 750} ج`, String(reefer.amount));
}
const day = demurrageOf(cfgFor(rule('local_reefer', 750, 'براد')), { from: 'محلي', load_at: T0, unload_at: at(36) });
ok(day.units === 4, 'براد ٣٦ ساعة = ٤ بلوكات', String(day.units));
ok(day.amount === 3000, '٤ بلوكات براد = ٣٠٠٠ في اليوم', String(day.amount));

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
