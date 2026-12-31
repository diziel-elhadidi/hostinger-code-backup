'use strict';
// تيست 3031 — حاسبة التكلفة قبل العرض (داخلية).
const T = require('./tripcost');
const out = {};

// تكلفة أرضية ٨٬٤٠٠ · أقل سعر بيع ١٢٬٠٠٠ · سعر البيع ١٥٬٠٠٠ · ٣٠ بالتة
require('./pricing')._set({
  get: () => ({ cost: { on: true } }),
  costFloor: (cfg, o) => ({ on: true, direct: 8400, floor: 12000, per_km: 28, per_ton: 280, diesel: 22.5, l100: 35, days: 2,
    lines: [{ label: 'سولار محمل', value: 5250 }, { label: 'سواق', value: 2000 }, { label: 'صيانة', value: 1150 }], missing: [] }),
  quote: (cfg, i, bad) => ({ total: 15000, lines: [{ label: 'سعر الطن من شرائح المسافة', value: 500 }] }),
});
const T2 = require('./tripcost');

const r = T2.compute({ km: 300, tons: 30, pallets: 30, truck: 'تريلا', cargo: 'جاف' });
out['1_cost_total'] = r.cost.total;
out['2_floor'] = r.floor;
out['3_sell'] = r.sell;
out['4_margin'] = r.margin;
out['5_per_pallet'] = r.per_pallet;
out['6_internal_flag'] = r.internal;
out['7_deny_client'] = T2.canUse({ role: 'portal' });
out['8_deny_driver'] = T2.canUse({ role: 'driver' });
out['9_allow_ops'] = T2.canUse({ role: 'operations' });
out['10_allow_sales'] = T2.canUse({ role: 'sales' });

try { T2.compute({ tons: 30, pallets: 30 }); out['11_missing_km'] = 'قبل (خطأ)'; }
catch (e) { out['11_missing_km'] = e.status + ' · ' + e.message; }
try { T2.compute({ km: 300, pallets: 30 }); out['12_missing_tons'] = 'قبل (خطأ)'; }
catch (e) { out['12_missing_tons'] = e.status + ' · ' + e.message; }

// موديل التكلفة مقفول ⇒ مفيش تكلفة، والسعر لسه بيطلع، والبالتة cost = null
require('./pricing')._set({ get: () => ({ cost: { on: false } }), costFloor: () => null, quote: () => ({ total: 15000, lines: [] }) });
const T3 = require('./tripcost');
const r3 = T3.compute({ km: 300, tons: 30, pallets: 0 });
out['13_cost_off'] = { cost_total: r3.cost.total, cost_on: r3.cost.on, sell: r3.sell, per_pallet_sell: r3.per_pallet.sell, per_pallet_cost: r3.per_pallet.cost };

console.log(JSON.stringify(out, null, 1));
