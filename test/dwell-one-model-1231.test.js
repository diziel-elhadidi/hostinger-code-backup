'use strict';
// ============================================================================
// test/dwell-one-model-1231.test.js
//
// قرار محمد ٣١ ديسمبر ٢٠٢٦ ٣:٠٥م («كل ٦ ب ٥٠٠»):
//   • ٦ ساعات مجاني، وبعدها ٥٠٠ لكل ٦ ساعات (فرش) · ٧٥٠ لكل ٦ ساعات (براد).
//   • مفيش سعر ساعة · مفيش سقف · مفيش بيات · أي جزء من البلوك = بلوك كامل.
//   • موديل واحد: dwellrule.js — وdwell.js (شاشة العطلة) وmeta.detHoursAmount (العطلة بالساعات) الاتنين بيقروا منه.
//
// الفحص بيقيس **السلوك**: بيقرا المبلغ الفعلي من الدالة، ويقارنه بالجدول ٠→٢٤، وبيتأكد إن المسارين متطابقين
// على ٧٢ ساعة. مش بيبحث عن أسماء ولا بيعدّ ملفات.
//
//   node test/dwell-one-model-1231.test.js
// ============================================================================
const DR = require('../dwellrule');
const M = require('../meta');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// الجدول اللي محمد وافق عليه
const FLAT = [0, 0, 0, 0, 0, 0, 0, 500, 500, 500, 500, 500, 500, 1000, 1000, 1000, 1000, 1000, 1000, 1500, 1500, 1500, 1500, 1500, 1500];
const REEF = FLAT.map((v) => v === 0 ? 0 : v / 500 * 750);

// ١) فرش ٠→٢٤ من المسار المباشر
for (let h = 0; h <= 24; h++) ok(DR.charge(h, { fee: DR.FEE_FLAT }).amount === FLAT[h], 'فرش ' + h + ' ساعة = ' + FLAT[h], DR.charge(h, { fee: DR.FEE_FLAT }).amount);
// ٢) براد ٠→٢٤
for (let h = 0; h <= 24; h++) ok(DR.charge(h, { fee: DR.FEE_REEFER }).amount === REEF[h], 'براد ' + h + ' ساعة = ' + REEF[h], DR.charge(h, { fee: DR.FEE_REEFER }).amount);
// ٣) نفس الأرقام من مسار meta (العطلة بالساعات القديمة) — موديل واحد
for (let h = 0; h <= 72; h++) {
  ok(M.detHoursAmount(h, 'جامبو', { src: 'المحلي الافتراضي' }, ['تريلا فرش (سطحة)']).amount === DR.charge(h, { fee: DR.FEE_FLAT }).amount, 'meta = القاعدة (فرش) عند ' + h);
  ok(M.detHoursAmount(h, 'تريلا', { src: 'المحلي الافتراضي' }, ['تريلا مبردة']).amount === DR.charge(h, { fee: DR.FEE_REEFER }).amount, 'meta = القاعدة (براد) عند ' + h);
}
// ٤) المشاكل الأربعة اتقفلت
ok(DR.charge(1).amount === 0, 'ساعة واحدة = صفر (مفيش ٥٠٠ على ساعة)', DR.charge(1).amount);
ok(DR.charge(8).amount === 500 && DR.charge(12).amount === 500 && DR.charge(13).amount === 1000, '٨ و١٢ = ٥٠٠ · ١٣ = ١٠٠٠');
ok(DR.charge(13).amount - DR.charge(12).amount === 500, 'قفزة ١٢→١٣ = ٥٠٠ بالظبط', DR.charge(13).amount - DR.charge(12).amount);
ok(DR.charge(24).amount === 1500 && DR.charge(24).amount > DR.charge(13).amount, '٢٤ ساعة أعلى من ١٣ — مفيش تجميد');
// ٥) مفيش سقف: المبلغ بيكبر بعد ٢٤
ok(DR.charge(25).amount === 2000 && DR.charge(31).amount === 2500 && DR.charge(49).amount === 4000, 'بعد ٢٤ بيكمل +٥٠٠ كل ٦ ساعات', [DR.charge(25).amount, DR.charge(31).amount, DR.charge(49).amount]);
// ٦) مفيش أرقام الموديل القديم
for (let h = 0; h <= 72; h++) { const a = DR.charge(h).amount; ok(a !== 640 && a !== 2640, 'مفيش ٦٤٠ ولا ٢٦٤٠ عند ' + h, a); ok(a % 500 === 0, 'كل مبلغ من مضاعفات ٥٠٠ عند ' + h, a); }
// ٧) الحدود: ٦:٠٠ صفر · ٦:٠١ بلوك
ok(DR.charge(6).amount === 0 && DR.charge(6.01).amount === 500, 'الحد: ٦ ساعات = ٠ · ٦:٠١ = ٥٠٠', [DR.charge(6).amount, DR.charge(6.01).amount]);
ok(DR.charge(12.01).amount === 1000, '١٢:٠١ = ١٠٠٠ (بلوك تاني بدأ)', DR.charge(12.01).amount);
// ٨) البراد من نوع الشاحنة
ok(DR.isReefer('تريلا مبردة') && DR.isReefer('براد') && !DR.isReefer('تريلا فرش (سطحة)'), 'تمييز البراد من نص نوع الشاحنة');
ok(DR.feeFor(['تريلا مبردة']) === 750 && DR.feeFor(['تريلا فرش (سطحة)']) === 500, 'البراد ٧٥٠ والفرش ٥٠٠');

// ٩) الحقول القديمة (سعر الساعة · السقف · البيات) اتشالت من التحقق — ساعات السماح لوحدها كفاية
ok(M.detHourlyError({ free_hours: 6 }) === null, 'حفظ ساعات السماح لوحده بينجح (مفيش سعر ساعة ولا سقف ولا بيات)', M.detHourlyError({ free_hours: 6 }));
ok(typeof M.detHourlyError({ free_hours: -1 }) === 'string', 'ساعات سماح سالبة بترجع خطأ');
ok(typeof M.detHourlyError({ free_hours: 6, block_hours: 0 }) === 'string', 'طول بلوك صفر بترجع خطأ');
const _clean = M.detProfileClean({ free_hours: 6, currency: 'EGP' });
ok(_clean.free_hours === 6 && _clean.rate && _clean.rate['جامبو'] > 0 && _clean.cap && _clean.cap['تريلا'] > 0, 'بروفايل مكان من غير rate/cap مابيرميش', _clean.rate);

console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
