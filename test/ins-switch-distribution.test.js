'use strict';
// ============================================================================
// test/ins-switch-distribution.test.js (٣١ ديسمبر ٢٠٢٦)
//   قرار محمد: احتياطي التأمين بيتقيد بمفتاح insurance_premium في **التوزيع الفعلي**
//   مش في moneyrule لوحده. التيست بيقيس نفس النقلة بالمفتاح مقفول ومفتوح على
//   pricelayer.splitPrice (المسار الحيّ) وعلى tripsplit.cfg، وبيتحقق إن الفرق
//   كله بيروح لنصيب ديزل.
//   node test/ins-switch-distribution.test.js
// ============================================================================
const H = require('./_evharness').boot('ins-switch-dist');
const D = require('../db');
const PL = require('../pricelayer');
const TS = require('../tripsplit');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const sw = (v) => { try { D.setSetting('insurance_premium', v); } catch (e) { console.log('WARN setSetting: ' + e.message); } };

const PRICE = 100000;
const run = () => PL.splitPrice(PRICE, 'single', null, 0);

sw('off');
const OFF = run();
sw('on');
const ON = run();

ok(OFF && OFF.ok === true, '٠) splitPrice بيشتغل (single · بدون سعر مورد)', JSON.stringify(OFF).slice(0, 140));
ok(ON && ON.ok === true, '٠) splitPrice بيشتغل والمفتاح مفتوح', JSON.stringify(ON).slice(0, 140));

const offRes = +(OFF.insurance_reserved || 0), onRes = +(ON.insurance_reserved || 0);
ok(offRes === 0, '١) المفتاح مقفول ⇒ احتياطي التأمين صفر في التوزيع الفعلي', offRes);
ok(onRes > 0, '٢) المفتاح مفتوح ⇒ الاحتياطي أكبر من صفر', onRes);
ok(r2(OFF.dizel_take - ON.dizel_take) === r2(onRes), '٣) الفرق كله راح لنصيب ديزل', (OFF.dizel_take - ON.dizel_take) + ' / ' + onRes);
ok(OFF.cost_budget === ON.cost_budget, '٣) نصيب العربية ما اتغيّرش', OFF.cost_budget + ' / ' + ON.cost_budget);
ok(OFF.agent === ON.agent, '٣) نصيب الوكيل ما اتغيّرش', OFF.agent + ' / ' + ON.agent);
ok(OFF.admin === ON.admin, '٣) الإداري ما اتغيّرش', OFF.admin + ' / ' + ON.admin);
ok(r2(r2(OFF.cost_budget + OFF.agent + OFF.dizel_take + offRes)) === r2(ON.cost_budget + ON.agent + ON.dizel_take + onRes), '٣) إجمالي التوزيع زي ما هو', '');
ok(OFF.insurance_bearer == null || offRes === 0, '٣) ومفيش تحميل تأمين على ديزل والمفتاح مقفول', OFF.insurance_bearer);

// ٤) نفس الحكاية على فرع سعر المورد المسجّل
const runCost = () => PL.splitPrice(PRICE, 'single', 70000, 0);
sw('off'); const OFF2 = runCost();
sw('on'); const ON2 = runCost();
if (OFF2 && OFF2.ok && ON2 && ON2.ok) {
  const o2 = +(OFF2.insurance_reserved || 0), n2 = +(ON2.insurance_reserved || 0);
  ok(o2 === 0, '٤) فرع سعر المورد: مقفول ⇒ صفر', o2);
  ok(n2 > 0, '٤) فرع سعر المورد: مفتوح ⇒ أكبر من صفر', n2);
  ok(r2(OFF2.dizel_take - ON2.dizel_take) === r2(n2), '٤) والفرق كله لديزل', (OFF2.dizel_take - ON2.dizel_take) + ' / ' + n2);
} else {
  ok(false, '٤) فرع سعر المورد ما اشتغلش', JSON.stringify(OFF2 || ON2).slice(0, 160));
}

// ٥) قسط مكتوب على النقلة: المفتاح مقفول ⇒ مفيش خصم
const runIns = () => PL.splitPrice(PRICE, 'single', null, 2000);
sw('off'); const OFFi = runIns();
sw('on'); const ONi = runIns();
if (OFFi && OFFi.ok && ONi && ONi.ok) {
  ok(+(OFFi.insurance_reserved || 0) === 0, '٥) قسط ٢٠٠٠ والمفتاح مقفول ⇒ احتياطي صفر', OFFi.insurance_reserved);
  ok(+(ONi.insurance_reserved || 0) === 2000, '٥) ومفتوح ⇒ القسط المكتوب بيكسب', ONi.insurance_reserved);
} else {
  ok(false, '٥) مسار القسط ما اشتغلش', JSON.stringify(OFFi || ONi).slice(0, 160));
}

// ٦) tripsplit.cfg بياخد المفتاح
sw('off');
const cOff = TS.cfg();
sw('on');
const cOn = TS.cfg();
ok(+(cOff.insurance_reserve_pct || 0) === 0, '٦) tripsplit: مقفول ⇒ نسبة الاحتياطي صفر', cOff.insurance_reserve_pct);
ok(+(cOn.insurance_reserve_pct || 0) > 0, '٦) tripsplit: مفتوح ⇒ النسبة أكبر من صفر', cOn.insurance_reserve_pct);

sw('off');
console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
process.exit(fails ? 1 : 0);
