'use strict';
// test/trip-08-load-gate-function.test.cjs — TRIP-08 «تم التحميل» — على مستوى الدالة
// البوابات اللي بتمنع التحويل لـ«تم التحميل»: سعر العميل · تحصيل مستحق الوصول · صور التحميل.
// التيست بيقيس الدالة/الحالة مباشرة مش مسار HTTP (مسار HTTP بيقف عند بوابة X-Task-Ref).
const H = require('./_ujops');
const { D } = H.boot('trip08fn');
const S = require('../stages');
const s = H.seed(D);

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  ✗ ' + l + (x ? '  — ' + x : '')); } else { pass++; console.log('  ✓ ' + l); } };

console.log('== حاجز سعر العميل (بند ٤٩٤) ==');
ok(typeof S.clientPriceOk === 'function', 'دالة حاجز سعر العميل موجودة');
if (typeof S.clientPriceOk === 'function') {
  const r = S.clientPriceOk(s.op);
  ok(r && r.ok === false, 'نقلة من غير سعر عميل: البوابة مقفولة', JSON.stringify(r));
  ok(r && /سعر/.test(String((r && r.why) || '')), 'السبب مكتوب وبيقول سعر', String(r && r.why));
}

console.log('== صور التحميل ==');
const n = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND ref_code=? AND kind='صور التحميل'").get(s.op).c;
ok(n === 0, 'نقلة من غير صورة تحميل: العدد صفر', String(n));

console.log('== بوابة تحصيل مستحق الوصول (بند ٤٩٥) ==');
let PG = null; try { PG = require('../paygate'); } catch (e) { PG = null; }
ok(!!PG && typeof PG.guard === 'function', 'بوابة الدفع قبل التحميل موجودة كدالة');

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
