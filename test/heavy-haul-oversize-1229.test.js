'use strict';
// test/heavy-haul-oversize-1229.test.js — HEAVY-HAUL-OVERSIZE (٣٠ ديسمبر ٢٠٢٦)
// البند (٢٧٨١): تصنيف الشحنة الثقيلة/الخارجة عن المقاسات من الأرقام، وتصاريحها، وجاهزيتها للتحرك.
// التيست بيقيس: حدود التصنيف · التصاريح المطلوبة لكل نوع · حالة كل تصريح (ناقص/منتهي/ساري) · الجاهزية.
const H = require('../heavyhaul');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

const LIMITS = { weight_tons: 60, width_m: 2.5, height_m: 4, length_m: 18, super_tons: 100 };

(function classification() {
  const normal = H.classifyLoad({ tons: 25, width_m: 2.4, height_m: 3.5, length_m: 16 }, LIMITS);
  ok('شحنة عادية = NORMAL ومفيش تصاريح', normal.class === 'NORMAL' && normal.required_permits.length === 0, normal);

  const heavy = H.classifyLoad({ tons: 75, width_m: 2.4, height_m: 3.5, length_m: 16 }, LIMITS);
  ok('٧٥ طن = HEAVY ومحتاج تصريح نقل ثقيل', heavy.class === 'HEAVY' && heavy.required_permits.some((p) => p.code === 'HEAVY_PERMIT'), heavy);

  const wide = H.classifyLoad({ tons: 20, width_m: 3.2, height_m: 3.5, length_m: 16 }, LIMITS);
  ok('عرض ٣٫٢ م = OVERSIZE ومحتاج تصريح مرور وموافقة مرور', wide.class === 'OVERSIZE' && wide.required_permits.some((p) => p.code === 'PASS_PERMIT') && wide.required_permits.some((p) => p.code === 'TRAFFIC_APPROVAL'), wide);
  ok('سبب الخروج عن المقاسات مذكور (OVERWIDTH)', wide.flags.some((f) => f.code === 'OVERWIDTH'), wide.flags);

  const superH = H.classifyLoad({ tons: 120, width_m: 3.5, height_m: 4.5, length_m: 22 }, LIMITS);
  ok('١٢٠ طن = SUPER ومحتاج مرافقة', superH.class === 'SUPER' && superH.required_permits.some((p) => p.code === 'ESCORT'), superH.required_permits);

  const tall = H.classifyLoad({ tons: 20, height_m: 4.6 }, LIMITS);
  ok('ارتفاع ٤٫٦ م لوحده كفاية يبقى OVERSIZE', tall.class === 'OVERSIZE', tall);

  const none = H.classifyLoad({}, LIMITS);
  ok('من غير أي رقم = NO_DIMS (مش بيتصنف عادي بالغلط)', none.flags.some((f) => f.code === 'NO_DIMS'), none);
  ok('كل تصنيف وسبب معاه عربي وإنجليزي', H.classifyLoad({ tons: 75 }, LIMITS).class_ar && wide.flags[0].ar && wide.flags[0].en, null);
})();

(function permitChecks() {
  const heavy = H.classifyLoad({ tons: 75 }, LIMITS);
  const missing = H.permitStatus(heavy, [], '2026-12-30');
  ok('من غير تصاريح = مش جاهز', missing.ready === false, missing);
  ok('التصريح الناقص مذكور بالنوع', missing.missing.includes('HEAVY_PERMIT'), missing.missing);
  ok('حالة «ناقص» مكتوبة بلغتين', missing.rows[0].state === 'MISSING' && missing.rows[0].state_ar && missing.rows[0].state_en, missing.rows[0]);

  const expired = H.permitStatus(heavy, [{ kind: 'HEAVY_PERMIT', expires_at: '2026-12-01' }], '2026-12-30');
  ok('تصريح منتهي = EXPIRED ومش جاهز', expired.ready === false && expired.rows[0].state === 'EXPIRED', expired.rows[0]);

  const valid = H.permitStatus(heavy, [{ kind: 'HEAVY_PERMIT', expires_at: '2027-01-31' }], '2026-12-30');
  ok('تصريح ساري = جاهز', valid.ready === true && valid.rows[0].state === 'VALID', valid);

  const noExpiry = H.permitStatus(heavy, [{ kind: 'HEAVY_PERMIT' }], '2026-12-30');
  ok('تصريح من غير تاريخ انتهاء = ساري', noExpiry.ready === true, noExpiry);

  const mixed = H.permitStatus(H.classifyLoad({ tons: 120, width_m: 3.5 }, LIMITS), [{ kind: 'HEAVY_PERMIT', expires_at: '2027-01-01' }, { kind: 'PASS_PERMIT', expires_at: '2026-01-01' }], '2026-12-30');
  ok('مخلوط: واحد ساري وواحد منتهي = مش جاهز', mixed.ready === false && mixed.counts.valid === 1 && mixed.counts.expired === 1, mixed.counts);
  ok('العدّات مطابقة للصفوف', mixed.counts.required === mixed.rows.length, mixed.counts);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('HEAVY-HAUL-OVERSIZE — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
