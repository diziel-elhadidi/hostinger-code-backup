'use strict';
// CLIENT-CONTRACTOR-NOT-CREATABLE — العميل بيضيف مقاوله من شاشة الخطة ويحفظ الخطة بيه
const N = require('./_named')('CLIENT-CONTRACTOR-NOT-CREATABLE');
const H = require('./_evharness').boot('contractor');
const PARTY = 'CD-CONTR1';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
const CK = H.sess(H.user('u_contr_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true }) }));
H.D.bump();
const api = (m, path, body) => {
  const s = body == null ? '' : JSON.stringify(body);
  return H.call(m, '/api/portal/contract-plans' + path, { cookie: CK, body, headers: s ? { 'content-length': String(Buffer.byteLength(s)) } : {} });
};
const plan = (contractor) => ({
  name: 'خطة الرمل', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'رمل', truck_type: 'تريلا',
  total_qty: 10, qty_unit: 'نقلة', agreed_price: 1000, price_unit: 'نقلة', cur: 'EGP',
  contractor, entity_kind: 'مصنع', entity_name: 'مصنع النيل', start_date: '2027-01-01', end_date: '2027-03-01',
  schedule: [{ due_date: '2027-01-15', amount: 5000, method: 'نقدي' }, { due_date: '2027-02-15', amount: 5000, method: 'نقدي' }],
});

(async () => {
  // ١) قبل: مقاول مش مسجل ⇒ رفض مفهوم (الحارس فضل شغال)
  let r = await api('POST', '', plan('CD-NOT-EXIST'));
  N.ok(r.status === 400 && /مش موجود/.test(String(r.body)), 'مقاول مش مسجل ⇒ ٤٠٠ برسالة واضحة', r.status + ' ' + String(r.body).slice(0, 160));

  // ٢) الشاشة بتضيف مقاول جديد من حساب العميل
  r = await api('POST', '/contractors', { name: 'مقاول النيل', phone: '01000000999' });
  N.ok(r.status === 200 && !!((r.json || {}).code), 'إضافة مقاول جديد من الشاشة ⇒ ٢٠٠ وكود', r.status + ' ' + String(r.body).slice(0, 200));
  const code = (r.json || {}).code;
  // صفوف سياق التيست بتتقرا جوه withTest (نفس نمط db.js)
  const row = H.D.withTest(() => H.db.prepare('SELECT code, type, tax_class, approval, notes FROM parties WHERE code=?').get(String(code))) || {};
  N.ok(String(row.type) === 'عميل باطن' && String(row.tax_class) === 'مقاول', 'الطرف اتكتب نوعه «عميل باطن» وتصنيفه «مقاول»', JSON.stringify(row));
  N.ok(String(row.approval) === 'بانتظار الموافقة', 'واعتماده «بانتظار الموافقة» — الإنشاء مش اعتماد', String(row.approval));
  N.ok(String(row.notes || '').includes(PARTY), 'ومربوط بالعميل اللي أضافه', String(row.notes));

  // ٣) القايمة بترجّعه للاختيار
  // القايمة في سياق التيست بتستثني صفوف التيست — بنعلّم المقاول كصف حقيقي (زي اللي بيحصل في برود) ونقراها
  H.D.withTest(() => { try { H.db.prepare("UPDATE parties SET is_test=0 WHERE code=?").run(String(code)); } catch (e) { } });
  H.D.bump();
  r = await api('GET', '/contractors');
  const list = (r.json || {}).contractors || [];
  N.ok(r.status === 200 && list.some((c) => c.code === code), 'قايمة المقاولين بترجّعه', JSON.stringify(list).slice(0, 200));
  N.ok(list.every((c) => !c.phone), 'والقايمة مفيهاش تليفونات ولا بيانات تجارية', JSON.stringify(list[0] || {}));

  // ٤) وبعد كده الخطة بتتحفظ بالمقاول الجديد
  r = await api('POST', '', plan(code));
  N.ok(r.status === 200, 'حفظ الخطة بالمقاول الجديد ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 200));
  const id = (r.json || {}).id || (r.json || {}).plan_id;
  N.ok(!!id, 'والخطة رجعت برقمها', JSON.stringify(r.json || {}).slice(0, 160));
  const saved = id ? H.db.prepare('SELECT contractor, status FROM contract_plans WHERE id=?').get(id) : {};
  N.ok(String((saved || {}).contractor || '') === String(code), 'والمقاول اتسجل على الخطة', JSON.stringify(saved));

  // ٥) نفس الاسم تاني ⇒ بيرجّع الموجود بدل ما يكرر طرف
  r = await api('POST', '/contractors', { name: 'مقاول النيل' });
  N.ok(r.status === 200 && (r.json || {}).code === code && (r.json || {}).existing === true, 'نفس الاسم مايكررش طرف جديد — بيرجّع الموجود', JSON.stringify(r.json || {}));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
