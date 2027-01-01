'use strict';
// PRICE-NO-OWNER-COST-BLOCKS — قرار محمد ١ يناير ٢٠٢٧ (رسالة 333985820 «موافق» عبر main):
//   مفيش تخمين لنصيب المالك. لو سعر المالك مش مسجل على النقلة، التسعير يترفض برسالة واضحة.
const path = require('path'), fs = require('fs');
const PL = require(path.join(__dirname, '..', 'pricelayer.js'));
let ok = 0, bad = 0;
const t = (c, l, x) => { if (c) { ok++; console.log('✓ ' + l); } else { bad++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) من غير تكلفة ⇒ رفض بكود ورسالة
const r = PL.splitPrice(20000, 'single', null, 0, null, {});
t(r && r.ok === false, 'من غير سعر مالك: الرد مرفوض', r && r.ok);
t(r && r.code === 'OWNER_COST_MISSING', 'الكود = OWNER_COST_MISSING', r && r.code);
t(r && /سعر المالك مش مسجل/.test(String(r.message || '')), 'الرسالة بتقول سعر المالك مش مسجل', r && r.message);

// ٢) مفيش نصيب مالك متخمّن في الرد
t(r && r.owner === undefined, 'مفيش نصيب مالك محسوب في الرد المرفوض');

// ٣) مع تكلفة ⇒ الحساب بيمشي والمالك = التكلفة بالحرف
const okr = PL.splitPrice(20000, 'single', 15000, 0, null, { hasAgent: true });   // التكلفة هى المعامل التالت
t(okr && okr.ok !== false, 'مع سعر مالك: الحساب بيمشي', okr && okr.code);
t(okr && Math.abs(Number(okr.agent) - 300) < 0.01, 'الوكيل = ٢٪ × سعر المالك (٣٠٠ من ١٥٬٠٠٠)', okr && okr.agent);

// ٤) المصدر مافيهوش نسبة ٨٠٪ كافتراضي للمالك
const src = fs.readFileSync(path.join(__dirname, '..', 'pricelayer.js'), 'utf8');
t(!/مفيش سعر مالك مسجّل: نبني من الأساس/.test(src), 'فرع «نبني من الأساس × نسبة المالك» اتشال');
t(/OWNER_COST_MISSING/.test(src), 'كود الرفض موجود في المصدر');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
