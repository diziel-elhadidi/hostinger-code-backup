'use strict';
// test_UJ_VENDOR_11_SERVICE_DONE — UJ-VENDOR-11 «تنفيذ الخدمة وإثباتها»
// العيب: طلب الشراء/الخدمة عنده حالة «متمم» (DONE) في الجدول، لكن مفيش أي مسار بيحطها —
//   يعني الخدمة بتتقبل وتفضل «مقبول» للأبد ومفيش إثبات تنفيذ. الإصلاح: POST .../purchases/done
//   بيسجل التنفيذ + الإثبات (صورة أو فاتورة) إجباري، وGET .../purchases/:id/proof بيعرضه.
const H = require('./_evharness').boot('vendor11');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  const PT = require('../portal');
  H.ins('parties', { code: 'SP-911', name: 'مزود خدمة', type: 'مورد', supplier_class: 'خدمة', provider_specialty: 'قطع غيار', phone: '01066600201', status: 'نشط', approval: 'معتمد' });
  const vid = H.ins('users', { username: 'sp911', name: 'مزود خدمة', role: PT.ROLE, party: 'SP-911', active: 1, salt: 's', hash: 'h', email: 'sp911@ex.com', email_verified: 1, perms: JSON.stringify({ kind: 'supplier' }) });
  const vck = H.sess(vid);
  H.ins('trucks', { code: 'TR-911', plate: 'ABC-911', status: 'نشط' });
  const aid = H.user('adm-v11', 'admin'); const ack = H.sess(aid);

  // ١) طلب خدمة من المزود نفسه
  // طلب الشراء بيتعمل من مساحة الموظف (مساحة المزود للقراءة بس — قاعدة موجودة)، والتنفيذ بيتسجل من الموظف
  // بالنيابة أو من المزود نفسه لو الطلب بتاعه.
  const c = await H.call('POST', '/api/vendor-admin/purchases', { cookie: ack, body: { party: 'SP-911', item: 'طقم فرامل', kind: 'قطع غيار', truck: 'TR-911', qty: 1, note: 'مطلوب بسرعة' } });
  ok(c.status === 200 && c.json && c.json.id, '١) طلب شراء/خدمة اتعمل', { s: c.status, j: c.json });
  const id = c.json.id;
  ok(c.json.status === 'مطلوب', '١) الطلب بيبدأ «مطلوب»', c.json);

  // ٢) ماينفعش تسجّل تنفيذ قبل القبول
  const early = await H.call('POST', '/api/vendor-admin/purchases/done', { cookie: ack, body: { id, proof_data: PNG, proof_name: 'p.png' } });
  ok(early.status === 400, '٢) تنفيذ قبل القبول بيترفض ٤٠٠', { s: early.status, j: early.json });

  // ٣) الإدارة بتقبل الطلب
  const dec = await H.call('POST', '/api/vendor-admin/purchases/decide', { cookie: ack, body: { id, ok: true, price: 1500, note: 'مقبول' } });
  ok(dec.status === 200, '٣) الإدارة بتقبل الطلب', { s: dec.status, j: dec.json });

  // ٤) تنفيذ من غير إثبات ⇒ مرفوض
  const noProof = await H.call('POST', '/api/vendor-admin/purchases/done', { cookie: ack, body: { id } });
  ok(noProof.status === 400 && /إثبات/.test(String((noProof.json || {}).error || '')), '٤) تنفيذ من غير إثبات مرفوض', { s: noProof.status, j: noProof.json });

  // ٥) تنفيذ بالإثبات ⇒ «متمم»
  const dn = await H.call('POST', '/api/vendor-admin/purchases/done', { cookie: ack, body: { id, proof_data: PNG, proof_name: 'proof.png', proof_note: 'الفرامل اتغيرت' } });
  ok(dn.status === 200 && dn.json && dn.json.status === 'متمم', '٥) التنفيذ بالإثبات بيسجل «متمم»', { s: dn.status, j: dn.json });
  const row = H.db.prepare('SELECT status, done_at, done_by, proof, proof_note FROM vendor_purchase_requests WHERE id=?').get(id);
  ok(row && row.status === 'متمم' && row.proof && row.done_at && /الفرامل/.test(String(row.proof_note)), '٥) الصف اتحدث: الحالة والتاريخ والإثبات', row);

  // ٦) الإثبات بيتعرض
  const pf = await H.call('GET', '/api/portal/vendor/purchase-proof/' + id, { cookie: vck });
  ok(pf.status === 200, '٦) إثبات التنفيذ بيتعرض للمزود', { s: pf.status });

  // ٧) تنفيذ تاني على نفس الطلب مرفوض
  const again = await H.call('POST', '/api/vendor-admin/purchases/done', { cookie: ack, body: { id, proof_data: PNG } });
  ok(again.status === 400 && /بالفعل/.test(String((again.json || {}).error || '')), '٧) التنفيذ المكرر مرفوض', { s: again.status, j: again.json });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
