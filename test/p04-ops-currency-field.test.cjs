'use strict';
// P04 · OPS-CUR-RAW-FIELD — «16400 s_cur» بدل «جنيه»: حقل العملة بيتعامل كأنه جنيه.
// القياس: نقلة بعملة مورد غير الجنيه، ونقرا اللي بيرجع من الـAPI.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04cur');
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO operations(code,status,c_rate,s_cur,c_cur,start_date,created_at,updated_at) VALUES('OP-CUR','جاري التنفيذ',16400,'USD','EGP','2026-12-31',?,?)").run(now, now);

  const r = await fetch(s.base + '/api/operations/OP-CUR', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const j = await r.json().catch(() => ({}));
  const o = j.op || j.row || j.data || j;
  console.log('  (الرد: ' + r.status + ' · s_cur=' + JSON.stringify(o.s_cur) + ' · c_cur=' + JSON.stringify(o.c_cur) + ' · c_rate=' + JSON.stringify(o.c_rate) + ')');
  ok(r.status === 200, 'النقلة بتتقرأ', 'status=' + r.status);
  ok(o.s_cur === 'USD', 'عملة المورد بترجع USD مش رقم ولا جنيه', 's_cur=' + JSON.stringify(o.s_cur));
  ok(o.c_cur === 'EGP', 'عملة العميل زي ما اتسجلت', 'c_cur=' + JSON.stringify(o.c_cur));
  ok(typeof o.s_cur !== 'number', 'خانة العملة مش رقم', String(typeof o.s_cur));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-ops-cur — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
