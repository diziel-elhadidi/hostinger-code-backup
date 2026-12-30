'use strict';
// test/load-consolidation-1229.test.js — LOAD-CONSOLIDATION (٣٠ ديسمبر ٢٠٢٦)
// البند (٢٧٨٦): تجميع أكتر من شحنة على نفس الخط في عربية واحدة بشرط السعة والبضاعة والمواعيد.
// التيست بيقيس قواعد التجميع النقية: نفس الخط · البضاعة · السعة · المواعيد · والأسباب بالعربي والإنجليزي.
const L = require('../loadconsolidation');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

(function laneAndCargo() {
  const same = L.canCombine({ from: 'القاهرة', to: 'الإسكندرية', tons: 10, cargo: 'جاف' }, { from: 'القاهرة', to: 'الإسكندرية', tons: 8, cargo: 'جاف' }, { capacity_tons: 25 });
  ok('نفس الخط ونفس البضاعة وجوه السعة = يتجمعوا', same.ok === true, same);

  const lane = L.canCombine({ from: 'القاهرة', to: 'الإسكندرية', tons: 5 }, { from: 'القاهرة', to: 'أسوان', tons: 5 }, {});
  ok('خط مختلف = مرفوض بسبب DIFFERENT_LANE', lane.ok === false && lane.reason === 'DIFFERENT_LANE', lane);

  const cargo = L.canCombine({ from: 'القاهرة', to: 'الإسكندرية', tons: 5, cargo: 'مبرد' }, { from: 'القاهرة', to: 'الإسكندرية', tons: 5, cargo: 'مجمد' }, {});
  ok('مبرد مع مجمد = مرفوض (مينفعش يتخلط)', cargo.ok === false && cargo.reason === 'DIFFERENT_CARGO', cargo);
})();

(function capacity() {
  const over = L.canCombine({ from: 'أ', to: 'ب', tons: 20 }, { from: 'أ', to: 'ب', tons: 10 }, { capacity_tons: 25 });
  ok('٢٠+١٠ أكبر من سعة ٢٥ = مرفوض', over.ok === false && over.reason === 'NO_CAPACITY', over);
  const edge = L.canCombine({ from: 'أ', to: 'ب', tons: 15 }, { from: 'أ', to: 'ب', tons: 10 }, { capacity_tons: 25 });
  ok('١٥+١٠ = ٢٥ بالظبط = مقبول', edge.ok === true, edge);
})();

(function windows() {
  const near = L.canCombine({ from: 'أ', to: 'ب', tons: 5, ready_at: 1000 }, { from: 'أ', to: 'ب', tons: 5, ready_at: 1000 + 3600 }, { window_hours: 24 });
  ok('فرق ساعة جوّه نافذة ٢٤ ساعة = مقبول', near.ok === true, near);
  const far = L.canCombine({ from: 'أ', to: 'ب', tons: 5, ready_at: 0 }, { from: 'أ', to: 'ب', tons: 5, ready_at: 3 * 86400 }, { window_hours: 24 });
  ok('فرق ٣ أيام = مرفوض TIME_WINDOW', far.ok === false && far.reason === 'TIME_WINDOW', far);
  const late = L.canCombine({ from: 'أ', to: 'ب', tons: 5, due_at: 1000 }, { from: 'أ', to: 'ب', tons: 5, ready_at: 5000 }, { window_hours: 24 });
  ok('شحنة جاهزة بعد آخر ميعاد التانية = مرفوضة', late.ok === false && late.reason === 'TIME_WINDOW', late);
})();

(function planning() {
  const plan = L.planGroups({
    capacity_tons: 25,
    shipments: [
      { code: 'S1', from: 'القاهرة', to: 'الإسكندرية', cargo: 'جاف', tons: 12 },
      { code: 'S2', from: 'القاهرة', to: 'الإسكندرية', cargo: 'جاف', tons: 10 },
      { code: 'S3', from: 'القاهرة', to: 'الإسكندرية', cargo: 'جاف', tons: 9 },
      { code: 'S4', from: 'القاهرة', to: 'أسوان', cargo: 'جاف', tons: 20 },
      { code: 'S5', from: 'القاهرة', to: 'الإسكندرية', cargo: 'مبرد', tons: 5 },
    ],
  });
  ok('٥ شحنات اتحولوا لمجموعات', plan.totals.shipments === 5, plan.totals);
  const groupOf = (code) => plan.groups.find((g) => g.items.some((i) => i.shipment === code));
  ok('S1 و S2 في مجموعة واحدة (٢٢ طن)', groupOf('S1').code === groupOf('S2').code, plan.groups.map((g) => g.items.map((i) => i.shipment)));
  ok('S3 لوحدها (٢٢+٩ أكبر من السعة)', groupOf('S3').items.length === 1, groupOf('S3'));
  ok('S4 على خط تاني = مجموعة مستقلة', groupOf('S4').code !== groupOf('S1').code, plan.groups.map((g) => g.lane));
  ok('S5 مبرد = مجموعة مستقلة عن الجاف', groupOf('S5').code !== groupOf('S1').code, plan.groups.map((g) => g.cargo));
  ok('الاستخدام محسوب صح (٢٢/٢٥)', groupOf('S1').utilization === 0.88, groupOf('S1').utilization);
  ok('عدد العربيات اللي اتوفرت = الشحنات − المجموعات', plan.totals.saved_trucks === 5 - plan.groups.length, plan.totals);
  ok('كل مجموعة ليها حالة عربي وإنجليزي', plan.groups.every((g) => g.state_ar && g.state_en), plan.groups[0]);
})();

(function edgeCases() {
  const bad = L.planGroups({ shipments: [{ code: 'X1', from: '', to: 'ب', tons: 0 }, { code: 'X2', from: 'أ', to: 'ب', tons: 30 }], capacity_tons: 25 });
  ok('شحنة بياناتها ناقصة = BAD_DATA', bad.unassigned.some((u) => u.shipment === 'X1' && u.reason === 'BAD_DATA'), bad.unassigned);
  ok('شحنة أكبر من السعة = NO_CAPACITY', bad.unassigned.some((u) => u.shipment === 'X2' && u.reason === 'NO_CAPACITY'), bad.unassigned);
  ok('كل سبب مكتوب عربي وإنجليزي', bad.unassigned.every((u) => u.reason_ar && u.reason_en), bad.unassigned);
  const empty = L.planGroups({ shipments: [] });
  ok('مفيش شحنات = نتيجة فاضية مش خطأ', empty.groups.length === 0 && empty.totals.shipments === 0, empty.totals);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('LOAD-CONSOLIDATION — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
