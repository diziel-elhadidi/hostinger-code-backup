'use strict';
// ============================================================================
// test/uj-order-02-places.test.js — UJ-ORDER-02 «من وإلى والمدقات»
//
// البند: الطلب لازم يحدد مكان التحميل ومكان التسليم، والرحلة ممكن تبقى أكتر من نقطة
// (نقاط مرتّبة: تحميل/تسليم) — والاتنين بيتحفظوا على الطلب نفسه.
// الاختبار بيتنفّذ على المسارين: لوحة الستاف (/api/offers) وبوابة العميل (/api/portal/requests).
//
//   node test/uj-order-02-places.test.js
// ============================================================================
const H = require('./_evharness').boot('order02');
const D = H.D;

const DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const base = { client: 'CL-O2', currency: 'EGP', s_currency: 'EGP', tons: 20, trucks_needed: 1, deliver_by: DELIVER_BY, weigh_tol: 0.003, start_date: DELIVER_BY, unit: 'طن', calc: 'بالوزن (طن)' };
const pbody = {
  from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة جافة', tons: 4, trucks_needed: 1, deliver_by: DELIVER_BY,
  calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'uninsured',
  from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18,
  unload_papers: 'تسليم واتساب', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', };

(async () => {
  // عزل البند: بوابة «موافقة شروط الدفع عند الطلب» (بند تاني، ٢٨ ديسمبر) بتتقفل هنا
  // عشان الفحص يقيس البوليصة/الأماكن بس — مش حقول جديدة من بنود تانية.
  D.setSetting('pay_terms_accept_mode', 'off');

  H.ins('parties', { code: 'CL-O2', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000931', client_class: 'فرد', credit_limit: 0 });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-O2', kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const adm = H.user('adm-o2', 'admin');
  const cuid = H.user('cl-o2', 'portal', { party: 'CL-O2' });
  const ck = H.sess(cuid);
  await H.call('POST', '/api/terms/accept', { cookie: ck, body: { accept: true } });

  // ---------- لوحة الستاف ----------
  const a = await H.call('POST', '/api/offers', { cookie: H.sess(adm), body: Object.assign({}, base, { to_place: 'أسيوط' }) });
  H.ok('ORDER-02) بدون مكان التحميل ⇒ مرفوض', a.status === 400 && /مكان التحميل/.test(String(a.body || '')), a.status + ' · ' + String(a.body).slice(0, 160));
  const b = await H.call('POST', '/api/offers', { cookie: H.sess(adm), body: Object.assign({}, base, { from_place: 'القاهرة' }) });
  H.ok('ORDER-02) بدون مكان التسليم ⇒ مرفوض', b.status === 400 && /مكان التفريغ/.test(String(b.body || '')), b.status + ' · ' + String(b.body).slice(0, 160));
  const c = await H.call('POST', '/api/offers', { cookie: H.sess(adm), body: Object.assign({}, base, { from_place: 'القاهرة', to_place: 'أسيوط' }) });
  const ccode = (c.json && (c.json.code || (c.json.row && c.json.row.code))) || null;
  const crow = ccode ? (D.db.prepare('SELECT from_place, to_place FROM offers WHERE code=?').get(ccode) || {}) : {};
  H.ok('ORDER-02) بالاتنين ⇒ الطلب اتعمل والاتنين محفوظين', (c.status === 200 || c.status === 201) && String(crow.from_place) === 'القاهرة' && String(crow.to_place) === 'أسيوط', JSON.stringify(crow));

  // ---------- بوابة العميل ----------
  const d = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, pbody, { from_place: '' }) });
  H.ok('ORDER-02) بوابة العميل: بدون مكان التحميل ⇒ مرفوض', d.status === 400, d.status + ' · ' + String(d.body).slice(0, 160));
  const e = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, pbody, { to_place: '' }) });
  H.ok('ORDER-02) بوابة العميل: بدون مكان التسليم ⇒ مرفوض', e.status === 400, e.status + ' · ' + String(e.body).slice(0, 160));

  // ---------- نقاط متعددة (مدقات الرحلة) ----------
  const stops = [{ type: 'load', place: 'القاهرة' }, { type: 'unload', place: 'بني سويف' }, { type: 'unload', place: 'أسيوط' }];
  const f = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, pbody, { stops }) });
  const fcode = (f.json || {}).code || null;
  H.ok('ORDER-02) طلب بنقاط متعددة = ٢٠٠', f.status === 200 && !!fcode, f.status + ' · ' + String(f.body).slice(0, 200));
  const frow = fcode ? (D.db.prepare('SELECT stops FROM offers WHERE code=?').get(fcode) || {}) : {};
  const storedStops = (() => { try { return JSON.parse(frow.stops || '[]'); } catch (x) { return []; } })();
  H.ok('ORDER-02) النقاط الثلاثة محفوظة على الطلب بترتيبها', storedStops.length === 3 && String(storedStops[0].place) === 'القاهرة' && String(storedStops[2].place) === 'أسيوط', JSON.stringify(storedStops).slice(0, 220));
  const g = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, pbody, { to_place: 'طنطا', tons: 3, stops: [{ type: 'xyz', place: 'القاهرة' }] }) });
  H.ok('ORDER-02) نقطة بنوع غلط مرفوضة', g.status === 400 && /load|unload/.test(String(g.body || '')), g.status + ' · ' + String(g.body).slice(0, 160));
  const h = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, pbody, { to_place: 'طنطا', tons: 3, stops: [{ type: 'load' }] }) });
  H.ok('ORDER-02) نقطة بدون مكان مرفوضة', h.status === 400 && /place/.test(String(h.body || '')), h.status + ' · ' + String(h.body).slice(0, 160));

  process.exit(H.done('uj-order-02-places'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
