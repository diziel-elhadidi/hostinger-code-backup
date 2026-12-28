'use strict';
// ============================================================================
// CREDIT-APPROVAL-ROUTE — المسار الداخلي لموافقة تأخير المستحقات.
//   مصدر القرار: محمد `289691877` عبر main ٧:١٣م · main ٧:٢١م (ملف راوت جديد + سطر تسجيل واحد)
//   · main ٩:٣٨م («حد كافي ⇒ آجل · موافقة ⇒ آجل بحد صفر · الاتنين غايبين ⇒ كاش»).
//   المقيس: ٢٠٠ فتح · ٤٠٣ للمحاسب · ٤٠٠ بلا مدة · ٤٠٠ لطرف ماوافقش · ٢٠٠ تمديد · ٢٠٠ إلغاء ·
//   ٢٠٠ غطاء خارجي · ٢٠٠ قراءة · التدقيق · والبوابة بتفتح بالحد أو بالموافقة.
//   node test/credit-approval-route-1228.test.js
// ============================================================================
const H = require('./_evharness').boot('caroute');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'CREDIT-APPROVAL-ROUTE: ' + l, x);
const D = H.D, ins = H.ins;
const R = require('../creditapproval-route');
const CG = require('../credit-gate');

ins('parties', { code: 'CL-Z', type: 'عميل مباشر', name: 'بلا حد', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
ins('offers', { code: 'OF-R1', date: '2026-12-20', client: 'CL-Z', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', tons: 20, trucks_needed: 1, price: 50000, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', pay_terms: 'آجل 30 يوم', is_test: 0 });
D.bump();

const call = async (p, method, u, body, url) => {
  let out = null, err = null;
  const ctx = {
    p: p, method: method, u: u, url: url || '/api/' + p.join('/'),
    req: { headers: {} }, res: {},
    readBody: async () => body || {},
    send: (r, st, b) => { out = { status: st, body: b }; },
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m); e.status = 404; return e; },
  };
  try { const handled = await R.route(ctx); if (!handled) out = { status: 0, body: 'not-handled' }; }
  catch (e) { err = e; }
  return { out: out, err: err };
};
const MGR = { username: 'mgr1', role: 'admin' };
const ACC = { username: 'acc1', role: 'accountant' };
const PARTS = [{ role: 'مورد', code: 'SUP-1', on_request: true, days: 30 }, { role: 'وكيل', code: 'AG-1', on_request: true, days: 45 }];

(async () => {
  // ١) مسار تاني ⇒ مش بتاعنا
  H.ok((await call(['offers', 'x'], 'GET', MGR)).out.status === 0, 'المسار التاني مش بيتخطف');

  // ٢) المحاسب مرفوض
  H.ok((await call(['admin', 'credit-approval'], 'GET', ACC, null, '/api/admin/credit-approval?offer=OF-R1')).err.status === 403, 'المحاسب مايقراش (٤٠٣)');
  H.ok((await call(['admin', 'credit-approval'], 'POST', ACC, { action: 'open', offer: 'OF-R1', client_days: 30 })).err.status === 403, 'المحاسب مايفتحش (٤٠٣)');

  // ٣) بلا مدة ⇒ ٤٠٠ NO_CLIENT_DAYS
  let r = await call(['admin', 'credit-approval'], 'POST', MGR, { action: 'open', offer: 'OF-R1', client_days: 0, parts: PARTS });
  H.ok(r.out.status === 400 && r.out.body.code === 'NO_CLIENT_DAYS', 'فتح بلا مدة ⇒ ٤٠٠', r.out.body);

  // ٤) طرف على الطلب ماوافقش ⇒ ٤٠٠ PARTY_NOT_APPROVED
  r = await call(['admin', 'credit-approval'], 'POST', MGR, { action: 'open', offer: 'OF-R1', client_days: 30, parts: [{ role: 'مورد', code: 'SUP-9', on_request: true, days: 0 }] });
  H.ok(r.out.status === 400 && r.out.body.code === 'PARTY_NOT_APPROVED', 'طرف ماوافقش ⇒ ٤٠٠', r.out.body);

  // ٥) البوابة قبل الموافقة: حد صفر ⇒ منع
  H.ok(CG.check('OF-R1').blocked === true, 'قبل الموافقة: حد صفر ⇒ منع');

  // ٦) الفتح بيمشي
  r = await call(['admin', 'credit-approval'], 'POST', MGR, { action: 'open', offer: 'OF-R1', client: 'CL-Z', client_days: 30, credit_amount: 60000, parts: PARTS, note: 'اتفاق واتساب' });
  H.ok(r.out.status === 200 && r.out.body.ok === true && r.out.body.id > 0, 'الفتح ٢٠٠', r.out.body);
  H.ok(r.out.body.due === '2027-01-20' || /^\d{4}-\d{2}-\d{2}$/.test(String(r.out.body.due)), 'الاستحقاق محسوب', r.out.body.due);
  const id1 = r.out.body.id;

  // ٧) البوابة بعد الموافقة: بتفتح حتى بحد صفر
  const g = CG.check('OF-R1');
  H.ok(g.blocked === false && g.approval && g.approval.id === id1, 'بعد الموافقة: بيعدّي بحد صفر', { code: g.code, approval: g.approval });

  // ٨) القراءة بترجّع السجل والاستحقاق
  r = await call(['admin', 'credit-approval'], 'GET', MGR, null, '/api/admin/credit-approval?offer=OF-R1');
  H.ok(r.out.status === 200 && r.out.body.approval && r.out.body.approval.id === id1 && r.out.body.allows && r.out.body.allows.ok === true, 'القراءة ٢٠٠ والسجل ظاهر', { approval: r.out.body.approval && r.out.body.approval.id, allows: r.out.body.allows });

  // ٩) التمديد إصدار جديد
  r = await call(['admin', 'credit-approval'], 'POST', MGR, { action: 'extend', id: id1, client_days: 45, credit_amount: 70000, parts: [{ role: 'مورد', code: 'SUP-1', on_request: true, days: 45 }] });
  H.ok(r.out.status === 200 && r.out.body.version === 2, 'التمديد ٢٠٠ بإصدار ٢', r.out.body);
  const id2 = r.out.body.id;

  // ١٠) الغطاء الخارجي
  r = await call(['admin', 'credit-approval'], 'POST', MGR, { action: 'cover', offer: 'OF-R1', kind: 'شركة تقسيط', company: 'تقسطلي', amount: 50000, contract_no: 'C-77' });
  H.ok(r.out.status === 200 && r.out.body.ok === true, 'الغطاء الخارجي ٢٠٠', r.out.body);

  // ١١) الإلغاء
  r = await call(['admin', 'credit-approval'], 'POST', MGR, { action: 'cancel', id: id2, note: 'العميل دفع كاش' });
  H.ok(r.out.status === 200 && r.out.body.status === 'ملغي', 'الإلغاء ٢٠٠', r.out.body);
  H.ok(CG.check('OF-R1').blocked === true, 'بعد الإلغاء: رجع منع (حد صفر ومفيش سجل مفتوح)');

  // ١٢) التدقيق
  const au = D.db.prepare("SELECT action, COUNT(*) c FROM audit WHERE action LIKE 'credit_approval_%' OR action='credit_external_cover' GROUP BY action").all();
  const acts = au.map((x) => x.action).sort();
  H.ok(acts.indexOf('credit_approval_open') >= 0 && acts.indexOf('credit_approval_extend') >= 0 && acts.indexOf('credit_approval_cancel') >= 0 && acts.indexOf('credit_external_cover') >= 0, 'كل حركة متسجلة في التدقيق', acts);

  const f = H.T.fail.length;
  console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
  process.exit(f ? 1 : 0);
})();
