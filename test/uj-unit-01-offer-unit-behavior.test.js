'use strict';
// UJ-UNIT-01 — الفورم بيبعت طريقة الحساب في خانة «وحدة الحساب»؛ السيرفر لازم يحوّلها لوحدة القياس الصح
// بدل ما يرفض الطلب، وأي قيمة غلط تفضل مرفوضة، وطريقة الحساب نفسها ما تتغيّرش.
//   node test/uj-unit-01-offer-unit-behavior.test.js
const H = require('./_evharness').boot('unit01b');
const D = H.D;
(async () => {
  const cookie = H.sess(H.user('adm-unit2', 'admin'));
  H.ins('parties', { code: 'CL-U2', name: 'عميل الوحدة ٢', type: 'عميل مباشر', tax_class: 'شركة' });
  const base = { pay_terms: 'immediate', pay_method: 'كاش', client: 'CL-U2', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22' };
  const post = (body) => H.call('POST', '/api/offers', { cookie, body });
  const rowOf = (r) => { const c = r.json && (r.json.code || (r.json.row && r.json.row.code) || (r.json.offer && r.json.offer.code)); return c ? D.db.prepare('SELECT unit, calc FROM offers WHERE code=?').get(String(c)) : null; };
  const CASES = [
    ['بالوزن (طن)', 'طن'],
    ['بالعدد', 'عربية'],
    ['إيجار يومي', 'عربية'],
  ];
  for (const [calc, want] of CASES) {
    const r = await post(Object.assign({}, base, { calc, unit: calc, qty_plan: 3 }));
    const row = rowOf(r);
    H.ok('«' + calc + '» في خانة الوحدة مايترفضش', r.status === 200 || r.status === 201, r.status + ' · ' + String(r.body).slice(0, 160));
    H.ok('«' + calc + '» ← الوحدة المخزّنة «' + want + '»', !!row && row.unit === want, row);
    H.ok('«' + calc + '» ← طريقة الحساب ما اتغيّرتش', !!row && row.calc === calc, row && row.calc);
  }
  // وحدة قياس حقيقية بتفضل زي ما هي
  const r2 = await post(Object.assign({}, base, { calc: 'بالعدد', unit: 'كيلو', qty_plan: 3 }));
  const row2 = rowOf(r2);
  H.ok('«كيلو» وحدة قياس حقيقية بتتقبل زي ما هي', !!row2 && row2.unit === 'كيلو', row2);
  // القيم الغلط لسه مرفوضة
  const r3 = await post(Object.assign({}, base, { calc: 'بالعدد', unit: 'وحدة مخترعة', qty_plan: 3 }));
  H.ok('وحدة مخترعة = ٤٠٠', r3.status === 400, r3.status + ' · ' + String(r3.body).slice(0, 160));
  const r4 = await post(Object.assign({}, base, { calc: 'طريقة مخترعة', unit: 'طن' }));
  H.ok('طريقة حساب مخترعة = ٤٠٠', r4.status === 400, r4.status + ' · ' + String(r4.body).slice(0, 160));
  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
