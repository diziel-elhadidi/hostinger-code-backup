'use strict';
// test_UJ_VENDOR_14_RATING_RENEWAL — UJ-VENDOR-14 «التقييم والتجديد»
// التقييم: بعد تنفيذ الخدمة («متمم») الإدارة بتقيّم المزود ١–٥ + ملاحظة، والمتوسط بيتحسب.
// التجديد: اعتماد المزود ليه تاريخ مراجعة (renewal_due)، والتجديد بيمدّه ١٢ شهر، واللي فات تاريخه
//   بيظهر في قايمة «مستحق مراجعة».
const H = require('./_evharness').boot('vendor14');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  H.ins('parties', { code: 'SP-914', name: 'مزود تقييم', type: 'مورد', supplier_class: 'خدمة', provider_specialty: 'قطع غيار', phone: '01066600301', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TR-914', plate: 'ABC-914', status: 'نشط' });
  const aid = H.user('adm-v14', 'admin'); const ack = H.sess(aid);

  // طلب خدمة → قبول → تنفيذ (بالإثبات)
  const c = await H.call('POST', '/api/vendor-admin/purchases', { cookie: ack, body: { party: 'SP-914', item: 'زيت موتور', kind: 'زيت', truck: 'TR-914', qty: 2 } });
  ok(c.status === 200 && c.json && c.json.id, '٠) طلب الخدمة اتعمل', { s: c.status, j: c.json });
  const id = c.json && c.json.id;
  await H.call('POST', '/api/vendor-admin/purchases/decide', { cookie: ack, body: { id, ok: true, price: 800 } });

  // ١) التقييم قبل التنفيذ مرفوض
  const early = await H.call('POST', '/api/vendor-admin/purchases/rate', { cookie: ack, body: { purchase_id: id, score: 5 } });
  ok(early.status === 400 && /تنفيذ/.test(String((early.json || {}).error || '')), '١) تقييم قبل التنفيذ مرفوض', { s: early.status, j: early.json });

  await H.call('POST', '/api/vendor-admin/purchases/done', { cookie: ack, body: { id, proof_data: PNG, proof_name: 'p.png' } });

  // ٢) تقييم بعد التنفيذ
  const r1 = await H.call('POST', '/api/vendor-admin/purchases/rate', { cookie: ack, body: { purchase_id: id, score: 5, note: 'سريع ومنظم' } });
  ok(r1.status === 200 && r1.json.score === 5, '٢) التقييم بيتسجل', { s: r1.status, j: r1.json });
  ok(r1.json && r1.json.ratings === 1 && r1.json.avg === 5, '٢) متوسط المزود اتحدث', r1.json);

  // ٣) تقييم غير صالح
  const bad = await H.call('POST', '/api/vendor-admin/purchases/rate', { cookie: ack, body: { purchase_id: id, score: 9 } });
  ok(bad.status === 400 && /١ لـ٥/.test(String((bad.json || {}).error || '')), '٣) تقييم بره ١–٥ مرفوض', { s: bad.status, j: bad.json });

  // ٤) تعديل التقييم لنفس الطلب (مش تكرار صف)
  const r2 = await H.call('POST', '/api/vendor-admin/purchases/rate', { cookie: ack, body: { purchase_id: id, score: 3 } });
  const list = await H.call('GET', '/api/vendor-admin/purchases/ratings?party=SP-914', { cookie: ack });
  ok(list.status === 200 && list.json.rows.length === 1 && list.json.avg === 3, '٤) التقييم بيتعدل على نفس الطلب (صف واحد)', { n: list.json.rows.length, avg: list.json.avg });

  // ٥) التجديد بيمدّ الاعتماد ١٢ شهر
  const ren = await H.call('POST', '/api/vendor-admin/purchases/renew', { cookie: ack, body: { party: 'SP-914' } });
  ok(ren.status === 200 && /^\d{4}-\d{2}-\d{2}$/.test(String(ren.json.renewal_due)), '٥) التجديد بيرجّع تاريخ مراجعة', { s: ren.status, j: ren.json });
  const prow = H.db.prepare("SELECT renewal_due FROM parties WHERE code='SP-914'").get();
  ok(prow && prow.renewal_due === ren.json.renewal_due, '٥) التاريخ اتخزن على المزود', prow);

  // ٦) قايمة المستحق مراجعة
  H.db.prepare("UPDATE parties SET renewal_due='2020-01-01' WHERE code='SP-914'").run();
  const due = await H.call('GET', '/api/vendor-admin/purchases/renewals', { cookie: ack });
  ok(due.status === 200 && (due.json.due || []).some((x) => x.code === 'SP-914'), '٦) المزود اللي فات تاريخه ظاهر في «مستحق مراجعة»', { s: due.status, n: (due.json.due || []).length });

  // ٧) غير الإدارة مايقيّمش
  const sid = H.user('sales-v14', 'sales'); const sck = H.sess(sid);
  const forb = await H.call('POST', '/api/vendor-admin/purchases/rate', { cookie: sck, body: { purchase_id: id, score: 4 } });
  ok(forb.status === 403, '٧) التقييم للإدارة بس (٤٠٣)', { s: forb.status });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
