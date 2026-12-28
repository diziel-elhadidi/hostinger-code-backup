'use strict';
// ============================================================================
// test/client-shipment-fields.test.js (٢٨ ديسمبر ٢٠٢٦ — طلب main لتطبيق العميل)
//   الحقول اللي التطبيق محتاجها من portal/shipment/:code، والقيم كلها من السيرفر:
//   live.speed_kmh (العمود بالمتر/ثانية والتحويل على السيرفر) · dwell_accrued_egp من dwell.compute ·
//   truck.license_exp/insurance_exp/days_left · delivery_date موجود في نفس الرد.
//   node test/client-shipment-fields.test.js
// ============================================================================
const H = require('./_evharness').boot('shipment-fields');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-SF', name: 'عميل حقول', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-SF', head_plate: 'ص ح ق 1', type: 'نقل', tons: 20, status: 'نشط', approval: 'معتمد', head_exp: '2027-01-10', insurance_exp: '2026-12-31' });
  H.ins('offers', { code: 'OF-SF', client: 'CL-SF', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-SF', offer: 'OF-SF', status: 'في الطريق', truck: 'TRK-SF', driver: 'DR-SF', start_date: today, approval: 'معتمد', delivery_date: '2026-12-30' });
  H.D.bump();
  // نقطة موقع بسرعة ٢٠ م/ث = ٧٢ كم/س
  D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)').run('OP-SF', 30.05, 31.25, 8, 20, Date.now());
  // علامات عطلة: تحميل اتعمل من ٥ ساعات (عشان المستحق يتحسب)
  const marks = { load: new Date(Date.now() - 5 * 3600 * 1000).toISOString(), unload: null };
  D.db.prepare('UPDATE operations SET dwell_json=? WHERE code=?').run(JSON.stringify({ marks }), 'OP-SF');

  const ck = H.sess(H.user('sf_client', 'portal', { party: 'CL-SF', perms: JSON.stringify({ owner: true, map: true }) }));
  const r = await H.call('GET', '/api/portal/shipment/OP-SF', { cookie: ck });
  ok(r.status === 200, '٠) شاشة النقلة ٢٠٠', r.status + ' ' + r.body.slice(0, 160));
  const j = r.json || {};

  // ١) السرعة
  ok(!!j.live, '١) فيه live', JSON.stringify(Object.keys(j).filter((k) => k === 'live')));
  ok(j.live && j.live.speed_kmh === 72, '١) speed_kmh = ٧٢ (٢٠ م/ث)', j.live && JSON.stringify({ s: j.live.speed, kmh: j.live.speed_kmh }));
  ok(j.live && j.live.age_min != null, '١) ومعاها عمر التحديث', j.live && j.live.age_min);

  // ٢) العطلة المستحقة من السيرفر
  ok(j.dwell_accrued_egp != null && Number.isFinite(Number(j.dwell_accrued_egp)), '٢) dwell_accrued_egp رقم من السيرفر', j.dwell_accrued_egp);
  ok(Number(j.dwell_accrued_egp) >= 0, '٢) ومش سالب', j.dwell_accrued_egp);
  ok(j.dwell_hours && typeof j.dwell_hours === 'object', '٢) ومعاها ساعات العطلة', JSON.stringify(j.dwell_hours));

  // ٣) رخصة/تأمين العربية
  ok(!!j.truck, '٣) فيه truck', JSON.stringify(j.truck));
  ok(j.truck && j.truck.license_exp === '2027-01-10', '٣) license_exp', j.truck && j.truck.license_exp);
  ok(j.truck && j.truck.insurance_exp === '2026-12-31', '٣) insurance_exp', j.truck && j.truck.insurance_exp);
  ok(j.truck && Number.isFinite(Number(j.truck.days_left)), '٣) days_left رقم', j.truck && j.truck.days_left);
  ok(j.truck && typeof j.truck.insurance_status === 'string' && j.truck.insurance_status.length > 0, '٣) insurance_status', j.truck && j.truck.insurance_status);
  ok(j.truck && j.truck.plate === 'ص ح ق 1', '٣) اللوحة بتظهر بعد «تم الاتفاق» (نفس القاعدة القائمة)', j.truck && j.truck.plate);

  // ٤) delivery_date في نفس الرد
  ok(j.delivery_date === '2026-12-30', '٤) delivery_date موجود', j.delivery_date);

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
