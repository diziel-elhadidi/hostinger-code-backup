'use strict';
// test_CONTRACT_TRUCK_TYPE_GUARD — TRUCK-TYPE-CONTRACT-GUARD (١ يناير ٢٠٢٧)
// العيب: مساران في بوابة العميل كانا بيخزّنوا نوع الشاحنة بقصّ نص بس (cl) وبيعدّوا لـD.insert('offers')
//   من غير حارس نوع الشاحنة اللي على مسار الموظف (server.js:670):
//   ١) portal.js:~2502 — «اطلب نقلة» من عقد متسعّر: العقد القديم المخزّن بنوع غلط كان بيولّد طلب غلط.
//   ٢) portal.js:~2550 — حفظ عقد جديد: العميل كان بيقدر يكتب أي نص في نوع الشاحنة.
//   الإصلاح: trucktype.assert على المسارين — ورسالة واضحة بتسمّي القيمة.
// قاعدة بيانات نضيفة خاصة بالتيست ده.
const H = require('./_evharness').boot('conttt');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } else { pass++; console.log('ok ' + l); } };
const BAD = 'تريلة', GOOD = 'تريلا';

(async () => {
  const uid = H.user('cl-con', 'portal', { party: 'CD-CON' }); const ck = H.sess(uid);
  H.ins('parties', { code: 'CD-CON', name: 'شركة العقد', type: 'عميل مباشر', client_class: 'شركة', phone: '01110001402', status: 'نشط', approval: 'معتمد' });
  // أوراق العميل المعتمدة (بوابة CLIENT-DOCS-GATE قبل أي طلب نقل)
  for (const k of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'CD-CON', kind: k, review: 'معتمد', name: k + '.pdf', stored: 'x/' + k });
  const cid = H.ins('client_contracts', { party_code: 'CD-CON', kind: 'open', trucks_count: 2, truck_type: BAD, duration: '١ يناير — ٣١ مارس', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'متسعّر', price: 5000, price_cur: 'EGP', qty_type: 'trips', qty_value: 10, start_date: '2027-01-01', end_date: '2027-03-31', created_at: new Date().toISOString() });
  const contractsBefore = H.db.prepare("SELECT COUNT(*) c FROM client_contracts WHERE party_code='CD-CON'").get().c;

  // ١) عقد متسعّر مخزّن بنوع غلط ⇒ «اطلب نقلة» يترفض، ومفيش طلب بيتعمل
  const o1 = await H.call('POST', '/api/portal/contracts/' + cid + '/order', { cookie: ck, body: {} });
  ok(o1.status === 400, '١) الطلب من عقد بنوع غلط بيترفض', { s: o1.status, b: String(o1.body).slice(0, 300) });
  ok(String(o1.body || '').includes(BAD), '١) الرسالة بتسمّي القيمة الغلط', String(o1.body).slice(0, 300));
  const badOffers = H.db.prepare("SELECT code,truck_type FROM offers WHERE client='CD-CON'").all();
  ok(badOffers.length === 0, '١) مفيش طلب اتكوّن من العقد الغلط', badOffers);

  // ٢) نفس العقد بعد تصحيح النوع ⇒ الطلب بيتعمل عادي بالقيمة الصح
  H.db.prepare('UPDATE client_contracts SET truck_type=? WHERE id=?').run(GOOD, cid);
  const o2 = await H.call('POST', '/api/portal/contracts/' + cid + '/order', { cookie: ck, body: {} });
  ok(o2.status === 200 && o2.json && o2.json.code, '٢) الطلب من عقد صحيح بيتعمل', { s: o2.status, b: String(o2.body).slice(0, 300) });
  const goodOffers = H.db.prepare("SELECT code,truck_type FROM offers WHERE client='CD-CON'").all();
  ok(goodOffers.length === 1 && goodOffers[0].truck_type === GOOD, '٢) الطلب اتكتب بنوع الشاحنة الصح', goodOffers);

  // ٣) حفظ عقد جديد بنوع غلط ⇒ يترفض ومفيش عقد بيتخزن
  const body = (tt) => ({ kind: 'open', from_place: 'القاهرة', to_place: 'الإسكندرية', duration: 'شهر', trucks_count: 2, qty_type: 'trips', qty_value: 10, start_date: '2027-01-01', end_date: '2027-02-01', ins_type: 'uninsured', truck_type: tt });
  const s1 = await H.call('POST', '/api/portal/contracts', { cookie: ck, body: body(BAD) });
  ok(s1.status === 400, '٣) حفظ عقد بنوع غلط بيترفض', { s: s1.status, b: String(s1.body).slice(0, 300) });
  ok(String(s1.body || '').includes(BAD), '٣) رسالة الحفظ بتسمّي القيمة الغلط', String(s1.body).slice(0, 300));
  const contractsAfterBad = H.db.prepare("SELECT COUNT(*) c FROM client_contracts WHERE party_code='CD-CON'").get().c;
  ok(contractsAfterBad === contractsBefore, '٣) مفيش عقد اتخزن بالنوع الغلط', { before: contractsBefore, after: contractsAfterBad });

  // ٤) حفظ عقد بنوع صحيح ⇒ بيتخزن عادي
  const s2 = await H.call('POST', '/api/portal/contracts', { cookie: ck, body: body(GOOD) });
  ok(s2.status === 200 && s2.json && s2.json.id, '٤) حفظ عقد بنوع صحيح بينجح', { s: s2.status, b: String(s2.body).slice(0, 300) });
  const created = H.db.prepare("SELECT id,truck_type FROM client_contracts WHERE party_code='CD-CON' AND id<>?").all(cid);
  ok(created.length === 1 && created[0].truck_type === GOOD, '٤) العقد اتخزن بالنوع الصح', created);

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
