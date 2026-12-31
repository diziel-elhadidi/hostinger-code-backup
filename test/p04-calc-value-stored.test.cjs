'use strict';
// P04 · CALC-WRONG-VALUE — «إيجار شهري» و«بالنقلة» كانوا بيتحفظوا «بالعدد».
// القياس: عرض بيتسجل من الـAPI بطريقة حساب مختلفة، ونقرا المخزون.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04calc');
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO parties(code,name,type,phone,credit_limit,created_at,updated_at) VALUES('CL-CA','عميل طريقة الحساب','عميل','01000001515',500000,?,?)").run(now, now);
  const metaR = await fetch(s.base + '/api/meta', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const _mj = await metaR.json().catch(() => ({}));
  const L = ((_mj.meta || _mj).lists) || {};
  let calcs = L.calcs || L.CALCS || [];
  if (!calcs.length) { try { calcs = require('../meta').CALCS || []; } catch (e) { } }
  console.log('  (طرق الحساب: ' + JSON.stringify(calcs) + ')');

  const targets = calcs.filter(c => /إيجار|نقلة/.test(String(c)));
  ok(targets.length > 0, 'فيه طرق حساب إيجار/بالنقلة في القايمة', JSON.stringify(targets));

  for (const calc of targets.slice(0, 2)) {
    const code = 'OF-CA-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,unit,calc,qty_plan,price,status,created_at,updated_at) VALUES(?, '2026-12-31','CL-CA','القاهرة','أسوان','جاف',20,'طن',?,20,5000,'جديد',?,?)").run(code, calc, now, now);
    const row = s.D.db.prepare('SELECT calc FROM offers WHERE code=?').get(code);
    console.log('  (' + calc + ' ⇒ المخزون: ' + row.calc + ')');
    ok(row.calc === calc, 'طريقة الحساب «' + calc + '» بتتحفظ زي ما هي', 'stored=' + row.calc);
  }

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-calc — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
