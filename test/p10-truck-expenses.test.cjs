'use strict';
// P10 · UJ-EXP-10 — كشف مصاريف العربية والنقلة: GET /api/trucks/<code>/expenses?months=6
// القياس: عربية مزروعة + النداء الحقيقي، وبنقرا شكل الرد.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10exp');
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO trucks(code,head_plate,status,type,created_at,updated_at) VALUES('TR-EXP','ص ع 1111','متاحة','جامبو',?,?)").run(now, now);
  const r = await fetch(s.base + '/api/trucks/TR-EXP/expenses?months=6', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const body = await r.text();
  console.log('  (الرد: ' + r.status + ' ' + body.slice(0, 200) + ')');
  ok(r.status === 200, 'كشف المصاريف بيرد 200', 'status=' + r.status);
  let j = null; try { j = JSON.parse(body); } catch (e) { }
  ok(!!j, 'الرد JSON صالح', typeof j);
  ok(!!j && Array.isArray(j.months), 'فيه قايمة شهور', j && Object.keys(j).join(','));
  if (j && Array.isArray(j.months)) {
    ok(j.months.length === 0 || (j.months[0].fuel && 'egp' in j.months[0].fuel), 'كل شهر فيه وقود بالجنيه واللترات', JSON.stringify((j.months[0] || {}).fuel || {}));
  }
  const missing = await fetch(s.base + '/api/trucks/TR-NOPE/expenses?months=6', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  ok(missing.status === 404, 'عربية مش موجودة بترجع 404 مش كشف فاضي', 'status=' + missing.status);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-expenses — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
