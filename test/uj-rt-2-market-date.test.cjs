'use strict';
// P10 · UJ-RT-2 — تاريخ سوق التعريفة المرجعية.
// ١) lookup بيرجّع market_date مع السعر. ٢) التاريخ الافتراضي = تاريخ اعتماد محمد 2026-12-22.
// ٣) تعديل الإعداد من الـAPI بيغيّر التاريخ اللي بيرجع من lookup (بعد إعادة تحميل الموديول).
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('rt2');
  try { s.D.db.prepare("INSERT INTO owner_accounts(username) VALUES('melhadidi')").run(); } catch (e) { }
  const RT = require('../reftariff.js');
  const row = RT.ROWS[0];
  const hit = RT.lookup({ from_place: RT.ORIGIN, truck_type: RT.TRUCK, tons: RT.TONS, to_place: row.name });
  ok(!!hit, 'lookup بيرجّع نتيجة', JSON.stringify(hit && hit.to));
  ok(!!hit && hit.market_date === RT.MARKET_DATE, 'النتيجة فيها market_date والافتراضي تاريخ الاعتماد', String(hit && hit.market_date));

  // تعديل التاريخ من الـAPI الحقيقي
  const put = await fetch(s.base + '/api/settings', { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ reftariff_market_date: '2027-01-15' }) });
  const pt = await put.text();
  ok(put.status === 200, 'تعديل تاريخ السوق من الـAPI اتحفظ', 'status=' + put.status + ' ' + pt.slice(0, 120));
  const after = RT.lookup({ from_place: RT.ORIGIN, truck_type: RT.TRUCK, tons: RT.TONS, to_place: row.name });
  ok(!!after && after.market_date === '2027-01-15', 'lookup بيرجّع التاريخ الجديد بعد التعديل', String(after && after.market_date));

  // تاريخ غلط مرفوض
  const badPut = await fetch(s.base + '/api/settings', { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ reftariff_market_date: '15/01/2027' }) });
  ok(badPut.status === 400, 'تاريخ بصيغة غلط مرفوض', 'status=' + badPut.status);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' uj-rt-2 — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
