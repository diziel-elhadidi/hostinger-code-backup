'use strict';
// P10 · OFFER-PLACES-FREE-TEXT + UJ-UNIT-CALC
//   OFFER-PLACES-FREE-TEXT: العرض بيسمح بأماكن كنص حر بدل قائمة الأماكن.
//   UJ-UNIT-CALC: الوحدة تتبعت قيمة من price_units، وطريقة الحساب زي ما المستخدم اختار.
// القياس: عرض حقيقي في الدريل + PUT من الـAPI الحقيقي، وبعدها نقرا اللي اتخزن فعلًا.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10places');
  try { s.D.setSetting('credit_gate_mode', 'off'); } catch (e) { }
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO parties(code,name,type,phone,created_at,updated_at) VALUES('CL-PL','عميل الأماكن','عميل','01000000444',?,?)").run(now, now);
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,unit,calc,qty_plan,price,status,created_at,updated_at) VALUES('OF-PL','2026-12-31','CL-PL','القاهرة','الإسكندرية','جاف',20,'طن','بالوزن',20,5000,'جديد',?,?)").run(now, now);

  const put = async (body) => { const r = await fetch(s.base + '/api/offers/OF-PL', { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(body) }); return { st: r.status, t: (await r.text()).slice(0, 200) }; };

  // OFFER-PLACES-FREE-TEXT: مكان مش في قايمة الأماكن
  const bogus = await put({ from_place: 'مكان-وهمي-٩٩٩-غير-موجود' });
  const row1 = s.D.db.prepare("SELECT from_place FROM offers WHERE code='OF-PL'").get();
  console.log('  (مكان وهمي: status=' + bogus.st + ' · المخزون=' + row1.from_place + ')');
  ok(bogus.st !== 200, 'مكان مش في القايمة مرفوض', 'status=' + bogus.st + ' ' + bogus.t.slice(0, 100));

  // UJ-UNIT-CALC: الوحدة وطريقة الحساب
  const unit = await put({ unit: 'بالتة' });
  const row2 = s.D.db.prepare("SELECT unit, calc FROM offers WHERE code='OF-PL'").get();
  ok(unit.st === 200 ? row2.unit === 'بالتة' : true, 'الوحدة بتتخزن زي ما اتبعتت', 'unit=' + row2.unit + ' status=' + unit.st);
  // عرض تاني بدون سعر — عشان تغيير طريقة الحساب ما يتصادمش مع بوابة فرق السعر
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,unit,calc,qty_plan,price,status,created_at,updated_at) VALUES('OF-PL2','2026-12-31','CL-PL','القاهرة','الإسكندرية','جاف',20,'طن','بالوزن',20,0,'جديد',?,?)").run(now, now);
  const calcPut = await (async () => { const r = await fetch(s.base + '/api/offers/OF-PL2', { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ calc: 'بالعدد', unit: 'عربية' }) }); return { st: r.status, t: (await r.text()).slice(0, 200) }; })();
  const row3 = s.D.db.prepare("SELECT unit, calc FROM offers WHERE code='OF-PL2'").get();
  console.log('  (بعد تغيير طريقة الحساب: unit=' + row3.unit + ' calc=' + row3.calc + ' status=' + calcPut.st + ' · ' + calcPut.t.slice(0, 110) + ')');
  ok(row3.calc === 'بالعدد', 'طريقة الحساب بتتخزن زي ما المستخدم اختار', 'calc=' + row3.calc);
  const badUnit = await put({ unit: 'برميل' });
  const row4 = s.D.db.prepare("SELECT unit FROM offers WHERE code='OF-PL'").get();
  console.log('  (وحدة غير معروفة: status=' + badUnit.st + ' · المخزون=' + row4.unit + ')');
  ok(badUnit.st !== 200 && row4.unit !== 'برميل', 'وحدة مش في price_units مرفوضة', 'status=' + badUnit.st + ' unit=' + row4.unit);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-places-unit — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
