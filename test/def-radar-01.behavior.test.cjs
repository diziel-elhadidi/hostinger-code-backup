'use strict';
// ============================================================================
// DEF-RADAR-01 — رادار الشريك بياخد نبضة truck_positions كمان مش device_locs بس
//   نبضة السواق بتتحفظ في truck_positions (رادار العمليات)؛ الرادار هنا كان
//   بيقرا device_locs بس، فعربية بنبضة جديدة من غير نقلة مفتوحة ماكانتش تظهر.
//   الإصلاح: 75d579ee · الأب: fa77a77b
// ============================================================================
const H = require('./_evharness').boot('defradar');
let pass = 0, fail = 0;
const CODE = 'DEF-RADAR-01';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const body = (r) => { let b = (r && (r.body || r.json)) || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } return b; };
(async () => {
  try {
    H.ins('parties', { code: 'PT-RD1', name: 'عميل الرادار', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', phone: '01000003333' });
    const uid = H.user('qa-radar', 'portal', { party: 'PT-RD1' });
    const ck = H.sess(uid);
    const D = require('../db');
    H.ins('trucks', { code: 'TR-RD1', head_plate: 'ق ر د ١١١', type: 'ستارة', status: 'نشط', approval: 'معتمد', rated_capacity_ton: 20 });
    // سواق مربوط بالعربية (من غير أي نقلة مفتوحة)
    D.db.prepare("INSERT INTO users (username, name, role, active, party) VALUES ('qa-drv','سواق','driver',1,'DRV-RD1')").run();
    const duid = Number(D.db.prepare("SELECT id FROM users WHERE username='qa-drv'").get().id);
    D.db.prepare("INSERT INTO drivers (code, name, user_id) VALUES ('DRV-RD1','سواق الرادار',?)").run(duid);
    D.db.prepare("INSERT INTO driver_links (truck, driver, status) VALUES ('TR-RD1','DRV-RD1','active')").run();
    // نبضة موقع في truck_positions من دقيقتين (مفيش device_locs خالص)
    D.db.prepare('INSERT INTO truck_positions (truck, ts, source, lat, lng) VALUES (?,?,?,?,?)').run('TR-RD1', Date.now() - 2 * 60000, 'radar', 30.05, 31.24);
    const r = await H.call('GET', '/api/portal/trucks/nearby?lat=30.04&lng=31.23&tons=5', { cookie: ck });
    const b = body(r);
    ok('الرادار رد ٢٠٠', r && r.status === 200, { status: r && r.status, b: String(JSON.stringify(b)).slice(0, 140) });
    const list = Array.isArray(b.trucks) ? b.trucks : [];
    const t = list.find((x) => x && x.code === 'TR-RD1') || {};
    ok('العربية ظهرت بنبضة truck_positions', t.code === 'TR-RD1', { count: b.count, codes: list.map((x) => x.code) });
    ok('وعمر النبضة دقيقتين', Math.abs(+t.minutes_ago - 2) <= 1, t.minutes_ago);
    ok('والمسافة محسوبة', t.distance_km != null && +t.distance_km < 5, t.distance_km);
  } catch (e) { ok('السيناريو بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
