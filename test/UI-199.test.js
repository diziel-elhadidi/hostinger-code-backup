// UI-199 — تسمية السعر على العميل: نطاق «من–إلى» من شيت الإدارة، مش رقم واحد (٧ حالات)
// node test/UI-199.test.js
const path = require('path');
const P = require(path.join(__dirname, '..', 'pricelabel'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const f = (n) => String(n) + ' ج.م';
ok(P.priceLabel({ price_min: 12000, price_max: 18000 }, f) === 'من 12000 ج.م إلى 18000 ج.م', '١) حد أدنى وأقصى = نطاق من–إلى', P.priceLabel({ price_min: 12000, price_max: 18000 }, f));
ok(P.priceLabel({ price_min: 18000, price_max: 12000 }, f) === 'من 12000 ج.م إلى 18000 ج.م', '٢) الترتيب بيتصلح (الأصغر الأول)', P.priceLabel({ price_min: 18000, price_max: 12000 }, f));
ok(P.priceLabel({ price_min: 9000 }, f) === 'من 9000 ج.م', '٣) حد أدنى بس = «من»', P.priceLabel({ price_min: 9000 }, f));
ok(P.priceLabel({ price_max: 9000 }, f) === 'حتى 9000 ج.م', '٤) حد أقصى بس = «حتى»', P.priceLabel({ price_max: 9000 }, f));
ok(P.priceLabel({ price: 15000 }, f) === '15000 ج.م', '٥) رقم واحد قديم لسه بيظهر (توافق)', P.priceLabel({ price: 15000 }, f));
ok(/بعد المراجعة/.test(String(P.priceLabel({}, f))), '٦) من غير سعر = «السعر بيوصلك بعد المراجعة»', JSON.stringify(P.priceLabel({}, f)));
ok(typeof P.priceLabel({ price_min: 12000, price_max: 18000 }, f) === 'string', '٧) بيرجّع نص جاهز للعرض', '');
console.log('\nUI-199: ' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
