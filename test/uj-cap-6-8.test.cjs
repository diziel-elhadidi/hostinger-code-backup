'use strict';
// UJ-CAP-8 · تقرير استخدام الأسطول — GET /api/capacity/fleet
// UJ-CAP-6 · خريطة مواقع — GET /api/devicesmap (نقاط الأجهزة على الخريطة، وللفريق الداخلي بس)
//   (الستة التانيين من عائلة UJ-CAP مغطيّين في test/uj-cap-api.test.js وuj-cap-evidence.test.js)
//   node test/uj-cap-6-8.test.cjs
const N = require('./_named')('UJ-CAP-6-8');
const H = require('./_evharness').boot('ujcap68');
(async () => {
  const MONTH = new Date().toISOString().slice(0, 7);
  H.ins('parties', { code: 'CL-CAP', name: 'عميل طاقة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TR-CAP1', head_plate: 'س ك ١', type: 'نقلة', status: 'متاحة', owner1: 'OW-CAP', gross_kg: 20000, empty_kg: 8000, is_test: 0 });
  H.ins('trucks', { code: 'TR-CAP2', head_plate: 'س ك ٢', type: 'نقلة', status: 'متاحة', owner1: 'OW-CAP', gross_kg: 20000, empty_kg: 8000, is_test: 0 });
  H.ins('offers', { code: 'OF-CAP', client: 'CL-CAP', status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', is_test: 0 });
  H.ins('operations', { code: 'OP-CAP1', offer: 'OF-CAP', client: 'CL-CAP', truck: 'TR-CAP1', status: 'تم التسليم', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', tons: 10, qty: 10, s_rate: 1000, s_cur: 'جنيه', c_rate: 1500, c_cur: 'جنيه', calc: 'ثابت', approval: 'معتمد', start_date: MONTH + '-02', delivery_date: MONTH + '-04', is_test: 0 });
  H.D.bump && H.D.bump();
  const ckAdmin = H.sess(H.user('cap_admin', 'admin', {}));
  const ckDriver = H.sess(H.user('cap_driver', 'driver', { party: 'DR-X' }));

  // UJ-CAP-8
  let r = await H.call('GET', '/api/capacity/fleet?month=' + MONTH, { cookie: ckAdmin });
  let j = (() => { try { return JSON.parse(r.body); } catch (e) { return {}; } })();
  N.ok(r.status === 200 && Array.isArray(j.rows), 'CAP-8: تقرير استخدام الأسطول بيرجع قايمة عربيات', r.status + ' ' + String(r.body).slice(0, 120));
  const mine = (j.rows || []).find((t) => String(t.code) === 'TR-CAP1') || {};
  N.ok(Number(mine.trips) >= 1, 'CAP-8: العربية اللي عليها نقلة ظاهرة بنقلة واحدة على الأقل', JSON.stringify(mine).slice(0, 140));
  N.ok(Number(mine.revenue) > 0, 'CAP-8: إيراد العربية محسوب من النقلة', mine.revenue);
  N.ok(Number(mine.busy_days) > 0, 'CAP-8: أيام الانشغال محسوبة', mine.busy_days);
  N.ok(j.pct != null && j.used >= 1 && j.trucks >= 2, 'CAP-8: نسبة الاستخدام والملخص (مستخدم/إجمالي)', JSON.stringify({ pct: j.pct, used: j.used, trucks: j.trucks }));

  // UJ-CAP-6
  r = await H.call('GET', '/api/devicesmap', { cookie: ckAdmin });
  j = (() => { try { return JSON.parse(r.body); } catch (e) { return {}; } })();
  N.ok(r.status === 200 && Array.isArray(j.pins) && !!j.colors, 'CAP-6: خريطة المواقع بترجع نقاط وألوان للأدوار', r.status + ' ' + String(r.body).slice(0, 120));
  r = await H.call('GET', '/api/devicesmap', { cookie: ckDriver });
  N.ok(r.status === 400 || r.status === 403, 'CAP-6: الخريطة مقفولة على غير الفريق (سواق مرفوض)', r.status + ' ' + String(r.body).slice(0, 100));
  N.done(null, { pass: 7 });
})().catch((e) => { console.log('CRASH ' + ((e && e.stack) || e)); process.exit(1); });
