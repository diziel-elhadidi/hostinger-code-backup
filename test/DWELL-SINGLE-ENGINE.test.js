'use strict';
// ============================================================================
// test/DWELL-SINGLE-ENGINE.test.js (٣١ ديسمبر ٢٠٢٦ — «شوفه بيتكرر فين وحله من جزره»)
//   العطلة ليها **موديلين** شغالين في الكود:
//     • بالساعات: meta.detHourly + meta.detHoursAmount (٦ ساعات سماح — قرار ٣١ ديسمبر)
//     • بالبلوكات: dwell.cfg/compute (٥٠٠ لكل ٦ ساعات — قرار ٢٨ ديسمبر)
//   الحارس ده بيقيس الاتنين على نفس الساعات ويفشل لما يختلفوا.
//   node test/DWELL-SINGLE-ENGINE.test.js
// ============================================================================
const H = require('./_evharness').boot('dwell-single-engine');
const D = require('../db');
const M = require('../meta');
const DW = require('../dwell');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const cfgH = M.detHourly({});
const rate = cfgH.rate['جامبو'];
const amount = (h) => r2(M.detHoursAmount(h, 'جامبو', cfgH).amount);
const nights = (h) => M.detHoursAmount(h, 'جامبو', cfgH).nights;

// ١) الحالات الأربع على الموديل بالساعات
ok(cfgH.free_hours === 6, '١) السماح ٦ ساعات', cfgH.free_hours);
ok(amount(3) === 0, '١) عطلة ٣ ساعات ⇒ صفر', amount(3));
ok(amount(7) === r2(1 * rate), '١) عطلة ٧ ساعات ⇒ ساعة واحدة بالسعر = ' + r2(1 * rate), amount(7));
const a13 = amount(13);
ok(a13 > 0, '١) عطلة ١٣ ساعة ⇒ مبلغ موجب', a13);
ok(nights(13) === 1, '١) و١٣ ساعة بتفتح ليلة بيات', nights(13));

// ٢) ⚠️ الـ١٣ ساعة: ٧ ساعات محسوبة بس **الحد الأقصى للشريحة** بيقصّها
const raw13 = r2(7 * rate);
const capped = a13 - (cfgH.night || 0);
ok(r2(capped) === r2(Math.min(raw13, cfgH.cap['جامبو'])), '٢) ١٣ ساعة: الشريحة التانية محدودة بالحد الأقصى', { محسوب: capped, بالسعر: raw13, cap: cfgH.cap['جامبو'] });
if (r2(capped) !== raw13) {
  ok(false, '٢) ⚠️ ٧ ساعات × السعر ≠ المبلغ — الحد الأقصى بيقصّ (' + raw13 + ' ⇒ ' + capped + '). ده قرار تسعير محتاج كلمة محمد');
} else {
  ok(true, '٢) ٧ ساعات بالسعر الكامل');
}

// ٣) الحارس: الموديل التاني (البلوكات) لازم يطابق — وده اللي بيفشل دلوقتي
const bc = DW.cfg();
ok(bc.free_load === 0 && bc.block_hours === 6 && bc.block_fee === 500, '٣) موديل البلوكات: سماح صفر · ٦ ساعات · ٥٠٠', JSON.stringify({ free: bc.free_load, h: bc.block_hours, fee: bc.block_fee }));
const blockFeeFor = (h) => (h <= bc.free_load ? 0 : Math.ceil((h - bc.free_load) / bc.block_hours) * bc.block_fee);
const h3 = amount(3), b3 = blockFeeFor(3);
const h7 = amount(7), b7 = blockFeeFor(7);
ok(r2(h3) === r2(b3), '٣) ٣ ساعات: بالساعات = بالبلوكات', { ساعات: h3, بلوكات: b3 });
ok(r2(h7) === r2(b7), '٣) ٧ ساعات: بالساعات = بالبلوكات', { ساعات: h7, بلوكات: b7 });

// ٤) نقلة بلا سعر: العطلة مالهاش سعر ⇒ صفر من غير كسر
const zero = M.detHoursAmount(0, 'جامبو', cfgH);
ok(r2(zero.amount) === 0, '٤) صفر ساعات ⇒ صفر', zero.amount);
ok(r2(M.detHoursAmount(-5, 'جامبو', cfgH).amount) === 0, '٤) ساعات سالبة ⇒ صفر (مفيش كسر)', M.detHoursAmount(-5, 'جامبو', cfgH).amount);

console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
process.exit(fails ? 1 : 0);
