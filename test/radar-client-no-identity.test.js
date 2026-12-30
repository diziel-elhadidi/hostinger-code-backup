'use strict';
// ============================================================================
// test/radar-client-no-identity.test.js — UJ-RADAR-PLATE-HIDDEN (٢٨ ديسمبر ٢٠٢٦، أمر main)
//   رادار العميل (`GET /api/radar/client`) شغال بقرار محمد، وشرطه الوحيد:
//   **هوية العربية والمالك والسواق والوكيل مخفية دايمًا** — مفيش لوحة ولا اسم ولا كود
//   مورد/وكيل ولا سعر مورد. التيست ده بيسجّل عربيات بلوحات وأصحاب وموردين ووكلاء
//   ومواقف حقيقية، وبيتحقق من الرد نفسه: مفيش حقل هوية، وكود العربية مرجع غير مقروء.
//   وكمان بيتحقق إن شاشة العمليات **لسه** شايفة اللوحة (مكسبناش إخفاء على حساب الإدارة).
//   node test/radar-client-no-identity.test.js
// ============================================================================
const H = require('./_evharness').boot('radar-client');
const D = require('../db');
const R = require('../radar');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  R.ensure();
  H.ins('parties', { code: 'SU-RD', name: 'مورد رادار', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-RD1', head_plate: 'س ر د 1', type: 'نقل', tons: 20, status: 'نشط', approval: 'معتمد', supplier: 'SU-RD', owner1: 'SU-RD', agent: 'AG-RD' });
  H.ins('trucks', { code: 'TRK-RD2', head_plate: 'س ر د 2', type: 'نقل', tons: 20, status: 'نشط', approval: 'معتمد', supplier: 'SU-RD', owner1: 'SU-RD' });
  const now = Date.now();
  D.db.prepare('INSERT OR REPLACE INTO truck_positions(truck,lat,lng,acc,speed,ts,source,driver,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run('TRK-RD1', 30.05, 31.25, 8, 0, now, 'gps', 'DRV-RD', new Date(now).toISOString());
  D.db.prepare('INSERT OR REPLACE INTO truck_positions(truck,lat,lng,acc,speed,ts,source,driver,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run('TRK-RD2', 30.06, 31.26, 8, 0, now, 'gps', 'DRV-RD2', new Date(now).toISOString());
  H.D.bump();

  const ck = H.sess(H.user('rd_client', 'portal', { party: 'CL-RD', perms: JSON.stringify({ owner: true }) }));
  H.ins('parties', { code: 'CL-RD', name: 'عميل رادار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });

  const CH = { 'x-app-area': 'client' };
  const r = await H.call('GET', '/api/radar/client?type=' + encodeURIComponent('نقل') + '&lat=30.04&lng=31.24&radius_km=50', { cookie: ck, headers: CH });
  ok(r.status === 200, '١) رادار العميل ٢٠٠', r.status + ' ' + r.body.slice(0, 160));
  const j = r.json || {};
  const list = j.trucks || [];
  ok(list.length >= 2, '١) فيه عربيات في الرد', list.length);

  const ID_FIELDS = ['plate', 'owner', 'supplier', 'agent', 'agent_name', 'driver', 'owner_name', 'supplier_name', 'name'];
  const leaks = [];
  for (const t of list) {
    for (const f of ID_FIELDS) if (f in t) leaks.push('truck.' + f);
    if (t.last && 'driver' in t.last) leaks.push('last.driver');
  }
  ok(leaks.length === 0, '٢) مفيش أي حقل هوية في أي عربية', [...new Set(leaks)].join(','));
  const raw = JSON.stringify(j);
  ok(raw.indexOf('TRK-RD1') > -1, '٢) كود العربية موجود كمفتاح ماركر (مش هوية ظاهرة)', 'truck key');
  ok(raw.indexOf('س ر د') === -1, '٢) اللوحة مش في الرد', 'plate leaked');
  ok(raw.indexOf('SU-RD') === -1, '٢) كود المورد مش في الرد', 'supplier leaked');
  ok(raw.indexOf('AG-RD') === -1, '٢) كود الوكيل مش في الرد', 'agent leaked');
  ok(raw.indexOf('DRV-RD') === -1, '٢) كود السواق مش في الرد', 'driver leaked');
  ok(list.every((t) => String(t.truck || '').length > 0), '٣) كل عربية ليها مفتاح', list.map((t) => t.truck).join(','));

  // نفس المفتاح لعربية واحدة في نداءين — التطبيق لسه يقيم يميّز الماركرز
  const r2 = await H.call('GET', '/api/radar/client?type=' + encodeURIComponent('نقل'), { cookie: ck, headers: CH });
  const refs1 = list.map((t) => t.truck).sort().join(',');
  const refs2 = ((r2.json || {}).trucks || []).map((t) => t.truck).sort().join(',');
  ok(refs1 === refs2 && refs1.length > 0, '٣) نفس المفاتيح في نداءين متتاليين', refs1 + ' vs ' + refs2);

  // مفيش أسعار موردين في الرد
  ok(!/price|cost|margin|rate_|egp|جنيه/i.test(JSON.stringify((list[0] || {}))), '٤) مفيش أي سعر مورد في عنصر العربية', JSON.stringify(list[0] || {}).slice(0, 160));

  // شاشة العمليات لسه شايفة اللوحة (الإخفاء للعميل بس)
  const staff = H.sess(H.user('rd_ops', 'operations', {}));
  const r3 = await H.call('GET', '/api/radar/empty-trucks?type=' + encodeURIComponent('نقل'), { cookie: staff });
  ok(r3.status === 200, '٥) رادار العمليات ٢٠٠', r3.status);
  const st = ((r3.json || {}).trucks || []);
  ok(st.some((t) => String(t.plate || '').indexOf('س ر د') > -1), '٥) العمليات لسه شايفة اللوحة', st.map((t) => t.plate).join('|'));

  // دور مش عميل ممنوع من رادار العميل
  const r4 = await H.call('GET', '/api/radar/client', { cookie: staff, headers: CH });
  ok(r4.status === 403, '٦) رادار العميل مقفول على غير العميل', r4.status);

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
