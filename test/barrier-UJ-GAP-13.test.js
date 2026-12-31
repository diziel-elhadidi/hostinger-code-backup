'use strict';
// ============================================================================
// test/barrier-UJ-GAP-13.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: دليل الطرق — كمائن · محطات · حالة طريق · سعر سولار بالمحطة.
//   node test/barrier-UJ-GAP-13.test.js
// ============================================================================
const B = require('./_barrier').boot('uj-gap-13');
const T = require('./_barrier').harness('UJ-GAP-13');
const RG = require('../roadguide');

T.ok(RG.KEYS.length === 4, 'أربع أنواع مدخلات', RG.KEYS);

RG.add({ kind: 'ambush', route_from: 'القاهرة', route_to: 'أسيوط', title: 'كمين بعد بوابة الكريمات', source: 'بلاغ سواق', severity: 'خطير' }, 'ops1');
RG.add({ kind: 'station', route_from: 'القاهرة', route_to: 'أسيوط', place: 'محطة بنزين الوطنية — بني سويف', title: 'محطة وقود ٢٤ ساعة', source: 'عمليات' }, 'ops1');
RG.add({ kind: 'road', route_from: 'القاهرة', route_to: 'أسيوط', title: 'تحويلة عند مدخل المنيا', source: 'عمليات', expires_at: '2027-01-15' }, 'ops1');
RG.add({ kind: 'fuel', route_from: 'القاهرة', route_to: 'أسيوط', place: 'محطة الوطنية بني سويف', title: 'سولار ١٣٫٧٥', price: 13.75, source: 'فاتورة محطة' }, 'ops1');
RG.add({ kind: 'fuel', route_from: 'القاهرة', route_to: 'أسيوط', place: 'محطة موبيل المنيا', title: 'سولار ١٢٫٩٠', price: 12.9, source: 'فاتورة محطة' }, 'ops1');
// مسار تاني مايظهرش في مسار القاهرة>أسيوط
RG.add({ kind: 'ambush', route_from: 'الإسكندرية', route_to: 'المنيا', title: 'كمين طريق صحراوي', source: 'بلاغ سواد' }, 'ops1');

const s = RG.summary('القاهرة', 'أسيوط', '2026-12-31');
T.ok(s.ambushes === 1, 'كمين واحد على المسار', s.ambushes);
T.ok(s.stations === 1, 'محطة واحدة', s.stations);
T.ok(s.road.length === 1, 'حالة طريق واحدة', s.road.length);
T.ok(s.fuel.length === 2, 'سعرين سولار على المسار', s.fuel.length);
T.ok(s.cheapest_fuel && s.cheapest_fuel.price === 12.9, 'أرخص سولار ١٢٫٩٠ (محطة موبيل)', s.cheapest_fuel);
T.ok(!s.items.some((x) => /صحراوي/.test(String(x.title))), 'مدخلات مسار تاني مش داخلة هنا');
T.ok(s.items.length === 5, '٥ مدخلات على المسار', s.items.length);

// صلاحية زمنية: المدخل اللي انتهى مايظهرش
const later = RG.summary('القاهرة', 'أسيوط', '2027-02-01');
T.ok(later.road.length === 0, 'حالة الطريق المنتهية اختفت بعد تاريخ الانتهاء', later.road);
T.ok(later.ambushes === 1, 'باقي المدخلات زي ما هي', later.ambushes);

let threw = null;
try { RG.add({ kind: 'fuel', title: 'سولار', source: 'x' }, 'ops1'); } catch (e) { threw = e; }
T.ok(!!threw && threw.status === 400, 'سعر سولار من غير مبلغ مرفوض', threw && threw.message);
let threw2 = null;
try { RG.add({ kind: 'ambush', title: 'كمين' }, 'ops1'); } catch (e) { threw2 = e; }
T.ok(!!threw2 && threw2.status === 400, 'مدخل من غير مصدر مرفوض', threw2 && threw2.message);
T.done();
