'use strict';
// ============================================================================
// test/15-party-docs-type.test.js — PARTY-DOCS-TYPE
// (قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main: المالك والسواق يرفعوا مستندات والنظام يعرف نوعها.)
// القاعدة: التعرف **اقتراح** من نص المستند، وبيرجع null لما مش واثق — والمستخدم يختار.
// اللي بنقيسه: الأنواع اللي الشريط محتاجها بتتعرف من نص عربي حقيقي، والأنواع القديمة ماكسرتش.
// التشغيل: node test/15-party-docs-type.test.js
// ============================================================================
const path = require('node:path');
const EX = require(path.join(__dirname, '..', 'docextract.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const D = typeof EX.detectType === 'function' ? EX.detectType : () => null;
const k = (s) => { try { const r = D(s); return r ? r.key : null; } catch (e) { return 'THROW'; } };

// ١) بطاقة الرقم القومي — النوع الجديد اللي محمد طلبه
ok(k('جمهورية مصر العربية — بطاقة تحقيق الشخصية — الرقم القومي ٢٩٠٠١٠١٢٣٤٥٦٧٨') === 'national_id', 'بطاقة الرقم القومي بتتعرف من النص العربي', k('الرقم القومي'));
ok(k('National ID Card — Arab Republic of Egypt') === 'national_id', 'بطاقة الرقم القومي بالإنجليزي');

// ٢) رخصة عربية — «رخصة سيارة» كانت ميتة قبل كده (ة مش مطبَّعة)
ok(k('رخصة سيارة أجرة — وزارة الداخلية') === 'vehicle_license', 'رخصة عربية من «رخصة سيارة» (كانت ميتة)');
ok(k('رخصة عربية — رقم اللوحة ط ب س ١٢٣٤') === 'vehicle_license', 'رخصة عربية من اسمها المباشر');
ok(k('Vehicle Licence — Arab Republic of Egypt') === 'vehicle_license', 'رخصة عربية بالإنجليزي (licence)');

// ٣) رخصة السواق
ok(k('رخصة قيادة درجة ثالثة — مهنة: سائق') === 'driving_license', 'رخصة سواق من «رخصة قيادة»');
ok(k('Driving License — category C') === 'driving_license', 'رخصة سواق بالإنجليزي');

// ٤) باقي أنواع الشريط
ok(k('عقد نقل بضائع بين الشركة والعميل') === 'contract', 'عقد');
ok(k('بوليصة شحن رقم ١٢٣٤') === 'waybill', 'بوليصة');
ok(k('فاتورة ضريبية — إجمالي ١٥٨٠٠ ج.م') === 'invoice', 'فاتورة');
ok(k('وثيقة تأمين إجباري على المركبة') === 'insurance', 'تأمين');
ok(k('السجل التجاري — رقم ٤٥٦') === 'commercial_register', 'سجل تجاري');
ok(k('البطاقة الضريبية — الرقم الضريبي ١٢٣٤٥٦٧٨٩') === 'tax_card', 'بطاقة ضريبية');

// ٥) مش واثق = null (مفيش تخمين)
ok(k('صورة فاتورة كهرباء') === 'invoice', 'نص واضح بيتعرف');
ok(k('') === null, 'نص فاضي ⇒ null');
ok(k('abc 123 xyz') === null, 'نص ملوش علاقة ⇒ null (المستخدم يختار)');
ok(k('ورقة مكتوب فيها كلام كتير من غير أي كلمة نوع') === null, 'نص عشوائي ⇒ null');

// ٦) حالات الحدود اللي main طلبها
ok(k('رخصة عربية وتأمين إجباري') === null, 'نص فيه نوعين (رخصة + تأمين) ⇒ null مش تخمين', k('رخصة عربية وتأمين إجباري'));
ok(k('عقد وبوليصة شحن') === null, 'عقد + بوليصة ⇒ null');
ok(k('بطاقة رقم قومي ٢٩٠٠١٠١٢٣٤٥٦٧٨') === 'national_id', '«بطاقة رقم قومي» من غير «ال»');
ok(k('DRIVING LICENSE CATEGORY C') === 'driving_license', 'إنجليزي بحروف كابيتال');
ok(k('VEHICLE LICENCE') === 'vehicle_license', 'VEHICLE LICENCE كابيتال');
ok(k('') === null && k(null) === null && k(undefined) === null, 'نص فاضي/null/undefined ⇒ null');

console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' passed / ' + fail + ' failed');
process.exit(fail ? 1 : 0);
