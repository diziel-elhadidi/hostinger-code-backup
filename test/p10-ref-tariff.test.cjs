'use strict';
// P10 · التعريفة المرجعية (UJ-RT-1 · UJ-RT-2 · UJ-RT-3 · UJ-RT-4 · UJ-RT-10)
// القياس: بننادي موديول التعريفة الحقيقي (reftariff.js) بمدخلات حقيقية ونقرا اللي بيرجعه.
const RT = require('../reftariff.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

// UJ-RT-1: سعر مرجعي لكل مسار ونوع عربية
ok(Array.isArray(RT.ROWS) && RT.ROWS.length === 11, 'التعريفة فيها ١١ وجهة', 'rows=' + (RT.ROWS || []).length);
const first = RT.ROWS[0];
ok(!!(first && first.name && +first.price > 0 && +first.km > 0), 'كل صف فيه وجهة ومسافة وسعر', JSON.stringify(first));
const hit = RT.lookup({ from_place: RT.ORIGIN, truck_type: RT.TRUCK, tons: RT.TONS, to_place: first.name });
ok(!!hit && hit.tariff === true && +hit.price === +first.price, 'lookup بيرجّع سعر الوجهة الصح', JSON.stringify(hit && { to: hit.to, price: hit.price }));
const miss = RT.lookup({ from_place: RT.ORIGIN, truck_type: 'جامبو', tons: RT.TONS, to_place: first.name });
ok(miss === null, 'نوع عربية بره التعريفة بيرجّع null (مش سعر غلط)', String(miss));

// UJ-RT-2: تاريخ السوق على التعريفة
const hasDate = RT.ROWS.some(r => r.date || r.market_date || r.updated_at || r.as_of);
const hasDateOnResult = !!(hit && (hit.date || hit.market_date || hit.as_of));
ok(hasDate || hasDateOnResult, 'التعريفة فيها تاريخ سوق ظاهر على الصف أو على النتيجة', 'keys=' + JSON.stringify(Object.keys(hit || {})));

// UJ-RT-3: مقارنة سعر البيع بالمرجعي (حد أدنى/أقصى استرشادي)
const ind = RT.indicative(1000);
ok(ind.indicative_min === 850 && ind.indicative_max === 1150, 'الاسترشادي ±١٥٪ مقرّب لأقرب ٢٥', JSON.stringify(ind));

// UJ-RT-4 + UJ-RT-10: حد أدنى للسعر وحارس
const guardFn = ['guard', 'checkPrice', 'enforce', 'floor', 'minPrice'].filter(k => typeof RT[k] === 'function');
ok(guardFn.length > 0, 'فيه حارس سعر جوه موديول التعريفة', 'exports=' + Object.keys(RT).join(','));

console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-reftariff — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : (pass ? 0 : 2));
