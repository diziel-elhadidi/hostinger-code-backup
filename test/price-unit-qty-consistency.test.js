'use strict';
// PRICE-UNIT-QTY-CONSISTENT — قرار محمد ١ يناير ٢٠٢٧ عبر main.
//   الطلب ORD-2027-000143 كان فيه ٣ أرقام: ٢٠٬٠٠٠ في الواجهة · price_hint ٨٬٠٠٠ · وحدة ٨٠٠ × ٥ طن = ٤٬٠٠٠.
//   النظام قبلهم كلهم. الفحص ده يثبت إن التسعير والاعتماد بيرفضوا أي رقمين مش متسقين.
const path = require('path');
const OF = require(path.join(__dirname, '..', 'orderflow.js'));
let ok = 0, bad = 0;
const t = (c, l, x) => { if (c) { ok++; console.log('✓ ' + l); } else { bad++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const C = OF.checkPriceConsistency;

// ١) الضابط السالب: الرقمين اللي حصلوا فعلًا ⇒ رفض
const r1 = C({ price: 20000, unit_price: 800, tons: 5 });
t(r1 && r1.code === 'PRICE_UNIT_QTY_MISMATCH', '٢٠٬٠٠٠ مقابل ٨٠٠×٥ ⇒ رفض', r1 && r1.code);
t(r1 && /4٠٠٠|4000/.test(String(r1.message).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))), 'الرسالة بتقول المتسق = ٤٠٠٠', r1 && r1.message);

// ٢) المتسق ⇒ يقبل
t(C({ price: 4000, unit_price: 800, tons: 5 }) === null, '٤٬٠٠٠ = ٨٠٠×٥ ⇒ مقبول');

// ٣) من weight_kg لما tons فاضي
t(C({ price: 4000, unit_price: 800, weight_kg: 5000 }) === null, 'الوزن بالكيلو ٥٠٠٠ ⇒ نفس الحساب');
t(C({ price: 8000, unit_price: 800, weight_kg: 5000 }) && C({ price: 8000, unit_price: 800, weight_kg: 5000 }).code === 'PRICE_UNIT_QTY_MISMATCH', '٨٬٠٠٠ على ٥ طن ⇒ رفض');

// ٤) الكمية صفر ⇒ رفض (مش قبول)
const r4 = C({ price: 4000, unit_price: 800, tons: 0, weight_kg: 0 });
t(r4 && r4.code === 'QTY_MISSING', 'كمية صفر ⇒ QTY_MISSING', r4 && r4.code);

// ٥) مفيش سعر وحدة ⇒ مفيش فحص (مش رفض كاذب)
t(C({ price: 4000, unit_price: 0, tons: 5 }) === null, 'بلا سعر وحدة ⇒ مفيش رفض كاذب');

// ٦) فرق نص جنيه مسموح (تقريب)
t(C({ price: 4000.4, unit_price: 800, tons: 5 }) === null, 'فرق أقل من نص جنيه ⇒ مقبول');

// ٧) المصدر: الفحص مربوط في مسار التسعير والاعتماد
const fs = require('fs');
const ofsrc = fs.readFileSync(path.join(__dirname, '..', 'orderflow.js'), 'utf8');
const pasrc = fs.readFileSync(path.join(__dirname, '..', 'priceapprove.js'), 'utf8');
t(/checkPriceConsistency\(\{ price: price/.test(ofsrc), 'مسار التسعير بيستخدم الفحص');
t(/checkPriceConsistency\(\{ price: _full\.price/.test(pasrc), 'مسار الاعتماد بيستخدم نفس الفحص');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
