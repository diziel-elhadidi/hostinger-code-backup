'use strict';
// ============================================================================
// TARIFF-RANGE-NOT-PERSISTED — بند من الموانع
//   العيب: النطاق الاسترشادي (أدنى −١٥٪ وأعلى +١٥٪) كان بيتحسب لتعريفة الوجهات بس، وأي خط تاني
//   التسعير بيرجّع سعر من غير نطاق ⇒ الحفظ مالوش حاجة يخزنها والنطاق بيضيع بعد الحفظ.
//   الإصلاح: كل تسعير بيرجّع indicative_min/indicative_max (±١٥٪)، وcreatePlan/updatePlan
//   بيخزنوهم في العمودين الموجودين، والقراءة بترجّعهم.
//   node test/tariff-range-persisted.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(Math.abs(+g - +w) < 1, l, `متوقع ${w} · طلع ${g}`);

const db = new DatabaseSync(':memory:');
const TP = require('../transportplans').create({
  db, now: () => '2026-12-25T09:00:00Z', audit: () => {}, settings: () => ({}),
  pricing: { get: () => ({ enabled: true }), quote: () => ({ price: 20000, per_ton: 1000, km: 400, note: 'خط عادي' }) },
  truckcap: null,
});
TP.ensure();

const est = TP.estimate({ from_place: 'الإسكندرية', to_place: 'القاهرة', tons: 20, truck_type: 'تريلا ستارة' });
same(est.price, 20000, 'TARIFF-RANGE: التسعير بيرجّع السعر ٢٠٠٠٠');
same(est.indicative_min, 17000, 'TARIFF-RANGE: النطاق الأدنى −١٥٪ = ١٧٠٠٠ (كان مش موجود خالص)');
same(est.indicative_max, 23000, 'TARIFF-RANGE: النطاق الأعلى +١٥٪ = ٢٣٠٠٠');

const plan = TP.create('CL-1', { name: 'خط القاهرة', from_place: 'الإسكندرية', to_place: 'القاهرة', tons: 20, truck_type: 'تريلا ستارة' }, 'acc');
ok(!!plan, 'TARIFF-RANGE: الخطة اتحفظت');
const back = TP.get('CL-1', plan.id);
same(back.indicative_min, 17000, 'TARIFF-RANGE: النطاق الأدنى اتحفظ واتقرا من القاعدة');
same(back.indicative_max, 23000, 'TARIFF-RANGE: النطاق الأعلى اتحفظ واتقرا من القاعدة');

// الخطة اللي حمولتها ناقصة: مفيش تسعير ⇒ مفيش نطاق (مفيش أرقام مخترعة)
const p2 = TP.create('CL-1', { name: 'بدون حمولة', from_place: 'أ', to_place: 'ب' }, 'acc');
const b2 = TP.get('CL-1', p2.id);
ok(b2.indicative_min == null && b2.indicative_max == null, 'TARIFF-RANGE: خطة بلا حمولة ⇒ مفيش نطاق (مش صفر مخترع)');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'TARIFF-RANGE-NOT-PERSISTED: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
