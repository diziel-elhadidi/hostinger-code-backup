'use strict';
// ============================================================================
// عطلة: ٦ ساعات مجانية بس، وبعدها بلوكات ٦ ساعات — فرش ٥٠٠ · براد ٧٥٠ (قرار محمد ٢١ ديسمبر)
//   node test/detention-blocks.test.js
// ============================================================================
const { demurrageOf } = require('../pricing');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const rule = (id, amount, truck, freeH, freeDays) => ({ id, label: id, match: 'محلي', truck: truck || '', free_load_h: freeH == null ? 6 : freeH, free_unload_h: 0, free_days: freeDays || 0, amount, currency: 'EGP', unit: 'block6' });
const cfgFor = (r) => ({ demurrage: { on: true, rules: [r] } });
const T0 = '2026-12-01T00:00:00Z';
const at = (h) => new Date(Date.parse(T0) + h * 3600e3).toISOString();

// ٦ ساعات مجانية: ٦=٠ · ٧=بلوك · ٢٤=٣ · ٣٦=٥
const cases = [[5, 0], [6, 0], [7, 1], [23, 3], [24, 3], [30, 4], [36, 5]];
for (const [h, blocks] of cases) {
  const flat = demurrageOf(cfgFor(rule('local', 500)), { from: 'محلي', load_at: T0, unload_at: at(h) });
  const reefer = demurrageOf(cfgFor(rule('local_reefer', 750, 'براد')), { from: 'محلي', load_at: T0, unload_at: at(h) });
  ok(flat.units === blocks, `فرش ${h}س → ${blocks} بلوك`, String(flat.units));
  ok(flat.amount === blocks * 500, `فرش ${h}س → ${blocks * 500} ج`, String(flat.amount));
  ok(reefer.units === blocks, `براد ${h}س → ${blocks} بلوك`, String(reefer.units));
  ok(reefer.amount === blocks * 750, `براد ${h}س → ${blocks * 750} ج`, String(reefer.amount));
}
// الدولي: بلوكات بعد المدة المجانية بالأيام
const gulf = demurrageOf(cfgFor(rule('gulf', 100, '', 0, 15)), { from: 'السعودية', load_at: T0, unload_at: at(15 * 24 + 7) });
ok(gulf.units === 2, 'الخليج بعد ١٥ يوم + ٧ ساعات = ٢ بلوك', String(gulf.units));
ok(gulf.amount === 200, 'الخليج ٢٠٠$', String(gulf.amount));
const sudan = demurrageOf(cfgFor(rule('sudan', 1500, '', 0, 15)), { from: 'السودان', load_at: T0, unload_at: at(15 * 24 + 1) });
ok(sudan.units === 1 && sudan.amount === 1500, 'السودان بلوك واحد بعد ١٥ يوم', String(sudan.amount));
const libya = demurrageOf(cfgFor(rule('libya', 1500, '', 0, 8)), { from: 'ليبيا', load_at: T0, unload_at: at(8 * 24 + 13) });
ok(libya.units === 3 && libya.amount === 4500, 'ليبيا ٣ بلوكات بعد ٨ أيام', String(libya.amount));
const rafah = demurrageOf(cfgFor(rule('rafah', 2000, '', 0, 3)), { from: 'رفح', load_at: T0, unload_at: at(3 * 24 + 6) });
ok(rafah.units === 1 && rafah.amount === 2000, 'رفح بلوك واحد بعد ٣ أيام', String(rafah.amount));

const fs = require('node:fs'), path = require('node:path');
const PR = fs.readFileSync(path.join(__dirname, '..', 'pricing.js'), 'utf8');
ok(!/free_load_h: 6, free_unload_h: 6/.test(PR), 'مفيش صف بـ١٢ ساعة مجانية');
ok(!/currency: 'EGP', unit: 'once'/.test(PR.replace(/currency: 'USD', unit: 'once'/g, '')), 'مفيش صف محلي بـonce');

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
