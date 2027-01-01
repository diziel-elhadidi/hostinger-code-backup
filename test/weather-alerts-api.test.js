'use strict';
// ============================================================================
// WEATHER-API (2026-12-28) — GET /api/weather?op=
//
// شرط main: ٤٠١ من غير جلسة، ٤٠٣ لأي حد مش من أطراف النقلة (عميل مش بتاعته)،
// واللي على النقلة (العميل صاحبها أو السواق) يشوف التحذيرات.
// القراءة من جدول weather_alerts (اللي المحرّك بيكتبه) — مش نداء مزوّد.
//   node test/weather-alerts-api.test.js
// ============================================================================
const H = require('./_evharness').boot('weather-api');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

(async () => {
  H.ins('parties', { code: 'CL-WX', name: 'عميل الطقس', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('parties', { code: 'CL-OTHER', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('parties', { code: 'DR-WX', name: 'سواق الطقس', type: 'سواق', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'F-WX', client: 'CL-WX', status: 'مقبول' });
  H.ins('operations', { code: 'OP-WX1', offer: 'F-WX', status: 'قيد التنفيذ', driver: 'DR-WX' });

  const W = require('../weather');
  W.ensure();
  D.db.prepare('INSERT INTO weather_alerts(op,metric,day,value,threshold,at,users) VALUES(?,?,?,?,?,?,?)').run('OP-WX1', 'wind', '2026-12-29', 55, 40, '2026-12-29T09:00', 4);
  D.db.prepare('INSERT INTO weather_alerts(op,metric,day,value,threshold,at,users) VALUES(?,?,?,?,?,?,?)').run('OP-WX1', 'rain', '2026-12-29', 6, 2, '2026-12-29T11:00', 4);

  const anon = await H.call('GET', '/api/weather?op=OP-WX1', {});
  ok(anon.status === 401, 'من غير جلسة → 401', anon.status + ' ' + anon.body.slice(0, 120));

  const ckClient = H.sess(H.user('wx_client', 'portal', { party: 'CL-WX', perms: JSON.stringify({ owner: true }) }));
  const mine = await H.call('GET', '/api/weather?op=OP-WX1', { cookie: ckClient });
  ok(mine.status === 200, 'العميل صاحب النقلة → 200', mine.status + ' ' + mine.body.slice(0, 160));
  const alerts = (mine.json && mine.json.alerts) || [];
  ok(alerts.length === 2, 'بيرجّع التحذيرين المسجلين للنقلة', JSON.stringify(alerts).slice(0, 200));
  ok(alerts.some((a) => a.metric === 'wind' && Number(a.value) === 55 && Number(a.threshold) === 40), 'تحذير الرياح بقيمته وعتبته', JSON.stringify(alerts[0] || {}));
  ok(alerts.some((a) => a.label && a.label_en), 'كل تحذير له عنوان عربي وإنجليزي', JSON.stringify(alerts.map((a) => [a.label, a.label_en])));

  const ckOther = H.sess(H.user('wx_other', 'portal', { party: 'CL-OTHER', perms: JSON.stringify({ owner: true }) }));
  const other = await H.call('GET', '/api/weather?op=OP-WX1', { cookie: ckOther });
  ok(other.status === 403, 'عميل مش على النقلة → 403', other.status + ' ' + other.body.slice(0, 140));
  ok(!/wind|رياح/.test(String(other.body || '')), 'الرد المرفوض مفيهوش أي بيانات تحذير', other.body.slice(0, 120));

  const ckDriver = H.sess(H.user('wx_driver', 'driver', { party: 'DR-WX' }));
  const drv = await H.call('GET', '/api/weather?op=OP-WX1', { cookie: ckDriver });
  ok(drv.status === 200, 'السواق اللي على النقلة → 200', drv.status + ' ' + drv.body.slice(0, 140));

  const ckOps = H.sess(H.user('wx_ops', 'operations', {}));
  const ops = await H.call('GET', '/api/weather?op=OP-WX1', { cookie: ckOps });
  ok(ops.status === 200, 'التشغيل → 200', ops.status + ' ' + ops.body.slice(0, 140));

  const missing = await H.call('GET', '/api/weather?op=OP-NOPE', { cookie: ckClient });
  ok(missing.status === 404, 'نقلة مش موجودة → 404', missing.status + ' ' + missing.body.slice(0, 120));

  const noOp = await H.call('GET', '/api/weather', { cookie: ckClient });
  ok(noOp.status === 400, 'من غير كود نقلة → 400', noOp.status + ' ' + noOp.body.slice(0, 120));

  console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
  H.done();
  process.exit(fails ? 1 : 0);
})();
