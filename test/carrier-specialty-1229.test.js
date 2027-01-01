'use strict';
// test/carrier-specialty-1229.test.js — CARRIER-SPECIALTY-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: تصنيف الناقل بالتخصص من نقلاته الفعلية. التيست بيقيس التصنيف والترشيح على بيانات ثابتة.
const C = require('../carrierspecialty');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

const rows = [
  // ناقل خط: ٨ من ١٠ على نفس الخط
  { supplier: 'S-LANE', lane: 'القاهرة→الإسكندرية', cargo: 'جاف', trips: 8 },
  { supplier: 'S-LANE', lane: 'القاهرة→أسيوط', cargo: 'جاف', trips: 2 },
  // ناقل بضاعة: ٧ من ١٠ مبرد على خطوط مختلفة
  { supplier: 'S-CARGO', lane: 'القاهرة→الإسكندرية', cargo: 'مبرد', trips: 4 },
  { supplier: 'S-CARGO', lane: 'الجيزة→طنطا', cargo: 'مبرد', trips: 3 },
  { supplier: 'S-CARGO', lane: 'القاهرة→المنصورة', cargo: 'جاف', trips: 3 },
  // متنوع
  { supplier: 'S-MIX', lane: 'القاهرة→الإسكندرية', cargo: 'جاف', trips: 5 },
  { supplier: 'S-MIX', lane: 'القاهرة→أسيوط', cargo: 'مبرد', trips: 5 },
  // جديد
  { supplier: 'S-NEW', lane: 'القاهرة→الإسكندرية', cargo: 'جاف', trips: 2 },
];

const list = C.classify(rows);

(function classification() {
  const by = new Map(list.map((x) => [x.supplier, x]));
  ok('كل ناقل اتصرّف مرة واحدة', list.length === 4, list.map((x) => x.supplier));
  ok('ناقل الخط = LANE على القاهرة→الإسكندرية', by.get('S-LANE').kind === 'LANE' && by.get('S-LANE').value === 'القاهرة→الإسكندرية', by.get('S-LANE'));
  ok('نسبة تخصص الخط ٠٫٨', by.get('S-LANE').lane_share === 0.8, by.get('S-LANE').lane_share);
  ok('ناقل البضاعة = CARGO على المبرد', by.get('S-CARGO').kind === 'CARGO' && by.get('S-CARGO').value === 'مبرد', by.get('S-CARGO'));
  ok('المتنوع = MIXED', by.get('S-MIX').kind === 'MIXED', by.get('S-MIX'));
  ok('أقل من ٣ نقلات = جديد', by.get('S-NEW').kind === 'NEW', by.get('S-NEW'));
  ok('الجديد ثقته أقل من الواحد', by.get('S-NEW').confidence < 1, by.get('S-NEW').confidence);
  ok('كل تصنيف معاه اسم عربي وإنجليزي', list.every((x) => x.kind_ar && x.kind_en), list.map((x) => [x.kind_ar, x.kind_en]));
  ok('الأكثر نقلات الأول', list[0].supplier === 'S-LANE' || list[0].supplier === 'S-CARGO', list.map((x) => [x.supplier, x.trips]));
  ok('أعلى ٣ خطوط لكل ناقل محفوظة كدليل', by.get('S-CARGO').lanes.length === 3, by.get('S-CARGO').lanes);
})();

(function laneRanking() {
  const ranked = C.rankForLane(list, 'القاهرة→الإسكندرية', '');
  ok('ترشيح خط بيرجّع المتخصصين عليه بس', ranked.length >= 1 && ranked.every((r) => r.score > 0), ranked);
  ok('متخصص الخط قبل المتنوع', ranked[0].supplier === 'S-LANE', ranked.map((r) => [r.supplier, r.score]));
  const cargoRanked = C.rankForLane(list, '', 'مبرد');
  ok('ترشيح بضاعة بيرجّع ناقل المبرد الأول', cargoRanked[0].supplier === 'S-CARGO', cargoRanked.map((r) => [r.supplier, r.score]));
  ok('الجديد درجته مخصومة (مش الأول على خطه)', C.rankForLane(list, 'القاهرة→الإسكندرية', '')[0].supplier !== 'S-NEW', null);
})();

(function helpers() {
  ok('تكوين الخط بالمخرطوم', C.laneOf('القاهرة', 'أسيوط') === 'القاهرة→أسيوط', C.laneOf('القاهرة', 'أسيوط'));
  ok('خط من ناحية واحدة مايكسرش', C.laneOf('القاهرة', '') === 'القاهرة→', C.laneOf('القاهرة', ''));
  const empty = C.classify([]);
  ok('مفيش صفوف = مفيش تصنيف (مش خطأ)', Array.isArray(empty) && empty.length === 0, empty);
  const bad = C.classify([{ supplier: '', lane: 'x', trips: 5 }]);
  ok('ناقل من غير كود بيتجاهل', bad.length === 0, bad);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('CARRIER-SPECIALTY-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
