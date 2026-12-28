'use strict';
// test/g4-UI-199.test.js — UI-199: السعر المعروض على العميل نطاق من–إلى من شيت الإدارة، مش رقم واحد.
const { ROOT, ok, done } = require('./_g4');
const path = require('node:path');
const P = require(path.join(ROOT, 'pricelabel'));
const f = (n) => String(n) + ' ج.م';
ok(P.priceLabel({ price_min: 12000, price_max: 18000 }, f) === 'من 12000 ج.م إلى 18000 ج.م', 'UI-199 · حد أدنى وأقصى = نطاق من–إلى', P.priceLabel({ price_min: 12000, price_max: 18000 }, f));
ok(P.priceLabel({ price_min: 18000, price_max: 12000 }, f) === 'من 12000 ج.م إلى 18000 ج.م', 'UI-199 · الترتيب بيتصلح (الأصغر الأول)');
ok(P.priceLabel({ price_min: 9000 }, f) === 'من 9000 ج.م', 'UI-199 · حد أدنى بس = «من»');
ok(P.priceLabel({ price_max: 9000 }, f) === 'حتى 9000 ج.م', 'UI-199 · حد أقصى بس = «حتى»');
ok(P.priceLabel({ price: 15000 }, f) === '15000 ج.م', 'UI-199 · رقم واحد قديم لسه بيظهر (توافق)');
ok(P.priceLabel({}, f) === P.ON_REQUEST, 'UI-199 · اللي مالوش سعر مابيعرضش رقم — بيقول السعر بيوصلك بعد المراجعة');
ok(P.priceLabel({ price_min: 0, price_max: null, price: null }, f) === P.ON_REQUEST, 'UI-199 · صفر مش سعر');
done('UI-199');
