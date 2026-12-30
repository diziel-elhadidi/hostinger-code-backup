'use strict';
// ============================================================================
// test/ui-124-price-accept.test.js — بند UI-124
// «لو جلب السعر فشل، الرسالة بتقول تقدر توافق على السعر وتكمل، والطلب بيتبعت
//  pricing_state=accepted من غير price_hint — موافقة على سعر محدش شافه».
//
// القاعدة: مفيش accepted من غير سعر. السيرفر بيرفض بخطأ واضح بدل ما يخزّن موافقة وهمية.
//   node test/ui-124-price-accept.test.js
// ============================================================================
const PS = require('../pricingstate');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

let r = PS.check({ pricing_state: 'accepted' });
ok(!r.ok && r.code === 'PRICE_NOT_SHOWN', '(١) accepted من غير سعر ⇒ مرفوض', r);
ok(/سعر/.test(String(r.error)) && /أعد تحميل/.test(String(r.error)), '(١) والرسالة بتقول السبب واللي يعمله', r.error);

ok(!PS.check({ pricing_state: 'accepted', price_hint: 0 }).ok, '(٢) price_hint صفر ⇒ مرفوض');
ok(!PS.check({ pricing_state: 'accepted', price_hint: 'abc' }).ok, '(٢) price_hint مش رقم ⇒ مرفوض');
ok(!PS.check({ pricing_state: 'accepted', price_hint: -5 }).ok, '(٢) price_hint سالب ⇒ مرفوض');

r = PS.check({ pricing_state: 'accepted', price_hint: 12000 });
ok(r.ok && r.state === 'accepted', '(٣) accepted مع سعر ظاهر ⇒ مقبول', r);

ok(PS.check({ pricing_state: 'needs_quotes' }).ok, '(٤) needs_quotes مقبولة');
r = PS.check({ pricing_state: 'counter', counter_price: 9000 });
ok(r.ok && r.state === 'counter', '(٤) counter مع سعر مقترح مقبولة', r);
ok(!PS.check({ pricing_state: 'counter' }).ok, '(٤) counter من غير سعر مرفوضة');
ok(PS.check({ pricing_state: 'أي حاجة' }).ok && PS.check({ pricing_state: 'أي حاجة' }).state === '', '(٤) قيمة غير معروفة = تتشال زي ما كانت');
ok(PS.check({}).ok, '(٤) من غير pricing_state خالص = مفيش تدخل');

const fs = require('node:fs');
const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'portal.js'), 'utf8');
ok(/require\('\.\/pricingstate'\)\.check\(\{ pricing_state: b\.pricing_state/.test(src), '(٥) بوابة الطلب في portal.js بتنادي القاعدة دي فعلًا');

console.log('\nUI-124: ' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
process.exit(fails ? 1 : 0);
