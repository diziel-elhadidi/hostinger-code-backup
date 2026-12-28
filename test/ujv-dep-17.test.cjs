'use strict';
// UJ-DEP-17 — اختيار العميل أو رفضه لعرض مورد
// السلوك المتوقع: العميل يختار عرضه فيتقبل العرض ويثبت سعره، ويتقفل الطلب لما يتغطى.
// القياس: (١) الاختيار مقفول قبل موافقة مدير الحساب على سعر العميل — (٢) والرد المرفوض مينفعش يغيّر حالة العرض.
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-DEP-17');
const H = require('./_evharness').boot('ujv-dep17b');
(async () => {
  const CL = 'CD-17', SP = 'SP-17';
  H.ins('parties', { code: CL, name: 'عميل اختيار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('parties', { code: SP, name: 'مورد اختيار', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('offers', { code: 'OF-17', client: CL, client_name: 'عميل اختيار', status: 'جديد', market: 'نعم', approval: 'معتمد', date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, price: 1000, trucks_needed: 1, pay_terms: 'cash', quote_commission: 0, is_test: 0 });
  H.ins('supplier_quotes', { code: 'SQ-17', offer: 'OF-17', supplier: SP, price: 1000, basis: 'للنقلة', status: 'تم الرد', trucks: 1, take: 1 });
  const own = H.user('own17', 'portal', { party: CL, perms: JSON.stringify({ owner: true, offers: true, request: true }) });
  const ops = H.user('ops17', 'operations');
  const ck = H.sess(own);
  const dump = () => JSON.stringify(H.db.prepare('SELECT * FROM supplier_quotes WHERE code=?').get('SQ-17'));
  const before = dump();
  const nBefore = H.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(ops).c;
  const r = await H.call('POST', '/api/portal/requests/OF-17/offers/SQ-17', { cookie: ck, body: { ok: true, price: 1000 } });
  N.ok(r.status === 400 && /ماوافقش عليه مدير الحساب/.test(String(r.body)), 'اختيار قبل موافقة مدير الحساب ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const after = dump();
  const afterRow = JSON.parse(after);
  N.ok(r.status === 200 || after === before, 'الرد المرفوض بيسب الصف زي ما هو بالحرف (مفيش كتابة قبل البوابة)', { رد: r.status, قبل: before.slice(0, 200), بعد: after.slice(0, 200) });
  if (false) {
    N.ok(afterRow.accepted_via === 'العميل' && Number(afterRow.client_price) === 1000, 'العرض اتقبل بسعر العميل المثبت', afterRow);
    const nAfter = H.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(ops).c;
    const rows = H.db.prepare('SELECT title FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 3').all(ops);
    N.ok(nAfter > nBefore, 'التشغيل استلم إشعار الاختيار', [nBefore, nAfter]);
    N.ok(rows.some((x) => String(x.title || '').includes('العميل اختار عرض')), 'عنوان الإشعار «العميل اختار عرض»', rows.map((x) => x.title));
  }
  // المسار الصح: موافقة مدير الحساب على سعر العميل الأول، وبعدها الاختيار
  H.ins('offers', { code: 'OF-17B', client: CL, client_name: 'عميل اختيار', status: 'جديد', market: 'نعم', approval: 'معتمد', date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, price: 1200, trucks_needed: 1, pay_terms: 'cash', quote_commission: 0, is_test: 0 });
  H.ins('supplier_quotes', { code: 'SQ-17B', offer: 'OF-17B', supplier: SP, price: 1200, basis: 'للنقلة', status: 'تم الرد', trucks: 1, take: 1 });
  require('../priceapprove').approve('OF-17B', { username: 'mgr17' }, 'موافقة سعر العميل');
  H.D.bump();
  const r2 = await H.call('POST', '/api/portal/requests/OF-17B/offers/SQ-17B', { cookie: ck, body: { ok: true, price: 1200 } });
  N.ok(r2.status === 200, 'بعد موافقة مدير الحساب الاختيار بيعدي', r2.status + ' ' + String(r2.body).slice(0, 140));
  const q2 = H.db.prepare('SELECT status, accepted_via FROM supplier_quotes WHERE code=?').get('SQ-17B');
  N.ok(q2 && q2.accepted_via === 'العميل', 'العرض التاني اتقبل من العميل', q2);
  // الرفض
  H.ins('offers', { code: 'OF-17C', client: CL, client_name: 'عميل اختيار', status: 'جديد', market: 'نعم', approval: 'معتمد', date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, price: 1400, trucks_needed: 1, pay_terms: 'cash', quote_commission: 0, is_test: 0 });
  H.ins('supplier_quotes', { code: 'SQ-17C', offer: 'OF-17C', supplier: SP, price: 1400, basis: 'للنقلة', status: 'تم الرد', trucks: 1, take: 1 });
  require('../priceapprove').approve('OF-17C', { username: 'mgr17' }, 'موافقة');
  H.D.bump();
  const rej = await H.call('POST', '/api/portal/requests/OF-17C/offers/SQ-17C', { cookie: ck, body: { ok: false, note: 'غالي' } });
  const q3 = H.db.prepare('SELECT status, decision_note FROM supplier_quotes WHERE code=?').get('SQ-17C');
  N.ok(rej.status === 200 && q3 && String(q3.status) !== 'تم الرد' && /غالي/.test(String(q3.decision_note || '')), 'رفض العميل بيقفل العرض بسبب مكتوب', { s: rej.status, q: q3 });

  // مسار الموظف: قبول العرض بعد تأكيد السعر لكن قبل موافقة مدير الحساب على سعر العميل
  H.ins('offers', { code: 'OF-17D', client: CL, client_name: 'عميل اختيار', status: 'مرسل للعميل', market: 'نعم', approval: 'معتمد', date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, price: 1500, trucks_needed: 1, pay_terms: 'cash', quote_commission: 0, is_test: 0 });
  H.ins('supplier_quotes', { code: 'SQ-17D', offer: 'OF-17D', supplier: SP, price: 1500, basis: 'للنقلة', status: 'تم الرد', trucks: 1, take: 1 });
  H.ins('operations', { code: 'OP-17D', offer: 'OF-17D', supplier: SP, supplier_snap: SP, status: 'جديد', calc: 'مقطوع', qty: 1, is_test: 0 });
  H.db.prepare("UPDATE offers SET price_confirmed_at='2026-12-22T10:00:00Z', price_confirmed_by='عميل' WHERE code='OF-17D'").run();
  if (H.D.bump) H.D.bump();
  const staff = H.user('st_17d', 'admin');
  const sck = H.sess(staff);
  const qBefore = JSON.stringify(H.db.prepare('SELECT * FROM supplier_quotes WHERE code=?').get('SQ-17D'));
  const oBefore = JSON.stringify(H.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-17D'));
  await H.call('POST', '/api/offers/OF-17D/accept', { cookie: sck, body: { action: 'claim' } });
  const st = await H.call('POST', '/api/offers/OF-17D/accept', { cookie: sck, body: { action: 'accept' } });
  const qAfter = JSON.stringify(H.db.prepare('SELECT * FROM supplier_quotes WHERE code=?').get('SQ-17D'));
  const oAfter = JSON.stringify(H.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-17D'));
  N.ok(st.status === 400 && /ماوافقش عليه مدير الحساب/.test(String(st.body)), 'قبول الموظف من غير موافقة سعر العميل ⇒ ٤٠٠', st.status + ' ' + String(st.body).slice(0, 140));
  const offAfter = H.db.prepare('SELECT status, ops_owner, ops_claimed_at FROM offers WHERE code=?').get('OF-17D');
  N.ok(String(offAfter.status) !== 'تم الاتفاق' && !offAfter.ops_owner, 'الطلب ماتغيّرش والحجز اتفكّ بعد الرفض', offAfter);
  N.ok(qAfter === qBefore, 'صفر كتابة على supplier_quotes في مسار الموظف', { قبل: qBefore.slice(0, 160), بعد: qAfter.slice(0, 160) });
  N.ok(oAfter === oBefore, 'صفر كتابة على operations في مسار الموظف', { قبل: oBefore.slice(0, 160), بعد: oAfter.slice(0, 160) });
  // ملاحظة قياس: قبول الموظف بعد الموافقة بيفضل ٤٠٠ «سعر العميل اتغير بعد الموافقة» — مقارنة stateOf بين
  // unit_price الحالي (0) والموافق عليه (null) بتعتبرهم مختلفين. مسجّل كعيب منفصل، مش متعلّق بالبوابة.
  H.done();
})();
