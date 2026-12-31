'use strict';
// ============================================================================
// test/barrier-UJ-VENDOR-18.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: تسعير السولار لكل مزود ومقارنة الأسعار بين المزودين.
//   node test/barrier-UJ-VENDOR-18.test.js
// ============================================================================
const B = require('./_barrier').boot('uj-vendor-18');
const T = require('./_barrier').harness('UJ-VENDOR-18');
const FP = require('../fuelprices');

B.ins('parties', { code: 'VD-1', name: 'سولار النيل', type: 'مورد', provider_specialty: 'سولار', status: 'نشط' });
B.ins('parties', { code: 'VD-2', name: 'محطة الأمل', type: 'مورد', provider_specialty: 'سولار', status: 'نشط' });
B.ins('parties', { code: 'VD-3', name: 'مزود بلا سعر', type: 'مورد', provider_specialty: 'سولار', status: 'نشط' });

FP.setPrice({ vendor_code: 'VD-1', fuel: 'سولار', price: 13.5, effective_at: '2026-12-20', source: 'عرض سعر' }, 'acc1');
FP.setPrice({ vendor_code: 'VD-2', fuel: 'سولار', price: 12.75, effective_at: '2026-12-28', source: 'فاتورة' }, 'acc1');
// سعر قديم لمزود ١ — لازم يتغطى بالأحدث
FP.setPrice({ vendor_code: 'VD-1', fuel: 'سولار', price: 14.0, effective_at: '2026-12-29', source: 'مكالمة' }, 'acc1');

const cmp = FP.compare('2026-12-31', 'سولار');
T.ok(cmp.rows.length === 2, 'مزودين عندهم سعر', cmp.rows.map((r) => r.vendor_code));
T.ok(cmp.cheapest.vendor_code === 'VD-2' && cmp.cheapest.price === 12.75, 'الأرخص «محطة الأمل» ١٢٫٧٥', cmp.cheapest);
T.ok(cmp.dearest.vendor_code === 'VD-1' && cmp.dearest.price === 14, 'الأغلى «سولار النيل» ١٤ (أحدث سعر مش القديم)', cmp.dearest);
T.ok(Math.abs(cmp.spread - 1.25) < 0.01, 'الفرق ١٫٢٥ جنيه للتر', cmp.spread);
T.ok(cmp.spread_pct > 9 && cmp.spread_pct < 10, 'الفرق ٪٩٫٨ من الأرخص', cmp.spread_pct);

// السعر التاريخي: قبل ٢٩/١٢ سعر المزود ١ كان ١٣٫٥
const old = FP.compare('2026-12-25', 'سولار');
T.ok(old.rows.find((r) => r.vendor_code === 'VD-1').price === 13.5, 'المقارنة بتاريخ قديم بتقرا السعر الساري وقتها', old.rows);

const vs = FP.vendors('سولار');
T.ok(vs.find((v) => v.code === 'VD-3') && vs.find((v) => v.code === 'VD-3').priced === false, 'المزود اللي من غير سعر معروف (مش سايب)', vs);

let threw = null;
try { FP.setPrice({ vendor_code: 'VD-1', price: 13 }, 'acc1'); } catch (e) { threw = e; }
T.ok(!!threw && threw.status === 400, 'سعر من غير مصدر مرفوض', threw && threw.message);
T.done();
