'use strict';
// p12-truck-max-payload-40t.test.js — بند الشيت TRUCK-MAX-PAYLOAD-40T-NOT-ENFORCED (P12)
// البند: السقف ٤٠ طن مش متطبّق. القياس على منطق المطابقة النقي (loadboard.matchTruck):
// العربية بتحمّل الشحنة لو حمولتها المسجلة ≥ المطلوب — ومفيش أي سقف أعلى بيحدد أقصى حمولة مسموحة للعربية.
// الفحص الرابع هو البند نفسه: عربية بحمولة مسجلة ١٠٠ طن بتطابق شحنة ٤٥ طن ⇒ لازم تترفض، وده اللي بيفشل.
const L = require('../loadboard');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
const T = (tons, extra) => Object.assign({ status: 'متاحة', type: 'تريلا', tons: tons, payload_tons: tons }, extra || {});
const LD = (tons) => ({ tons: tons, truck_type: 'تريلا' });

// ١) عربية ٣٠ طن وشحنة ٤٥ ⇒ مرفوضة بسبب الحمولة
const r1 = L.matchTruck(LD(45), T(30));
ok(r1.ok === false && r1.why.some((w) => /أقل من المطلوب/.test(w)), '١) عربية ٣٠ طن لشحنة ٤٥ طن ⇒ مرفوضة «الحمولة أقل من المطلوب»', r1);

// ٢) عربية ٤٠ طن وشحنة ٤٥ ⇒ مرفوضة
const r2 = L.matchTruck(LD(45), T(40));
ok(r2.ok === false, '٢) عربية ٤٠ طن لشحنة ٤٥ طن ⇒ مرفوضة', r2);

// ٣) عربية ٤٠ طن وشحنة ٤٠ ⇒ مقبولة
const r3 = L.matchTruck(LD(40), T(40));
ok(r3.ok === true, '٣) عربية ٤٠ طن لشحنة ٤٠ طن ⇒ مقبولة', r3);

// ٤) حمولة غير مسجلة ⇒ مرفوضة برسالة واضحة
const r4 = L.matchTruck(LD(20), { status: 'متاحة', type: 'تريلا' });
ok(r4.ok === false && r4.why.some((w) => /غير مسجلة/.test(w)), '٤) عربية بلا حمولة مسجلة ⇒ مرفوضة «غير مسجلة»', r4);

// ٥) السقف ٤٠ طن — البند نفسه: عربية بحمولة مسجلة ١٠٠ طن لشحنة ٤٥ لازم تترفض
const r5 = L.matchTruck(LD(45), T(100));
ok(r5.ok === false, '٥) عربية بحمولة مسجلة ١٠٠ طن لشحنة ٤٥ ⇒ لازم تترفض (سقف ٤٠ طن) — البند المفتوح', r5);

console.log('\np12-truck-max-payload-40t: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
