'use strict';
// test/NEG-COUNTER-FLOW.test.js — سعر العميل المقترح لازم يوصل للمبيعات ويتسجل في سجل التفاوض.
// NEG-REQUEST-COUNTER-NO-STAFF-FLOW: counter_price/pricing_state كانوا بيتخزنوا على الطلب ومحدش بيقراهم.
// NEG-REQUEST-PRICE-NO-HISTORY: سجل الجولات بيقرا من price_log الموجود (عمود offer) — مفيش جدول جديد.
const fs = require('fs'), path = require('path');
let okc = 0, bad = 0;
const ok = (c, m, x) => { if (c) { okc++; console.log('✓ ok ' + m); } else { bad++; console.log('✗ FAIL ' + m + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const PA = fs.readFileSync(path.join(__dirname, '..', 'priceapprove.js'), 'utf8');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');

ok(/p\[2\] === 'price-history'/.test(PA), '١) مسار سجل التفاوض موجود');
ok(/FROM price_log WHERE offer=\?/.test(PA), '٢) السجل بيقرا من price_log بالعمود offer (مفيش جدول جديد)');
ok(/p\[2\] === 'counter-answer'/.test(PA), '٣) مسار الرد على اقتراح العميل موجود');
ok(/\['sales', 'admin', 'executive'\]\.includes/.test(PA), '٤) الرد متاح للمبيعات والإدارة بس');
ok(/act === 'accept'/.test(PA) && /if \(!cur\) throw bad/.test(PA), '٥) القبول بيحتاج سعر مقترح موجود');
ok(/UPDATE offers SET price=\?/.test(PA) && /counter_price=NULL/.test(PA), '٦) القبول/العرض التاني بيحط السعر وبيشيل الاقتراح');
ok(/price_rounds=COALESCE\(price_rounds,0\)\+1/.test(PA), '٧) كل رد بيزوّد جولة تفاوض');
ok(/pricelog'\)\.add\('عميل'/.test(PA), '٨) كل رد بيتسجل سطر في price_log');
ok(/offer_counter_accept|offer_counter_reoffer/.test(PA), '٩) الرد بيتسجل في التدقيق');

ok(/pricing_state \|\| ''\) === 'counter'/.test(APP), '١٠) الواجهة بتعرف الطلبات اللي عليها اقتراح سعر');
ok(/العميل اقترح سعر/.test(APP), '١١) شارة تنبيه للمبيعات بسعر العميل المقترح');
ok(/counter-answer/.test(APP) && /action: 'accept'/.test(APP), '١٢) زرار «اقبل السعر المقترح» بينادي المسار');
ok(/action: 'reoffer'/.test(APP), '١٣) زرار «اعرض سعر تاني» بينادي المسار بسعر جديد');
ok(/price-history/.test(APP) && /سجل التفاوض/.test(APP), '١٤) زرار «سجل التفاوض» بيقرا من مسار السجل');
ok((META.match(/'counter_price'/g) || []).length === 1 && (META.match(/'pricing_state'/g) || []).length === 1, '١٥) حقلين counter_price/pricing_state معرّفين مرة واحدة بس');
console.log('\nCOUNTER ok=' + okc + ' bad=' + bad);
process.exit(bad ? 1 : 0);
