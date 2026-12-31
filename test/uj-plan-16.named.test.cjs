'use strict';
// UJ-PLAN-16: العقد من خطة بسعر تقديري بيتكتب عليه إنه تقديري بانتظار تأكيد العمليات
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-16');
(async () => {
  // ٣١ ديسمبر: نفس سبب UJ-PLAN-15 — عقد السعر الثابت محتاج خطة متسعّرة (transportplans.js:481).
  const a = await create();
  // ٣١ ديسمبر: عقد السعر الثابت بيرفض خطة من غير سعر (transportplans.js:481)، والبند بيقول «بسعرها» —
  // فبنسعّر الخطة في التجهيز. السعر رقم تجهيز مش رقم منتج.
  H.db.prepare('UPDATE transport_plans SET est_price=?, est_cur=? WHERE id=?').run(49500, 'EGP', a.id);
  const r = await api('POST', '/' + a.id + '/contract', { duration: '٣ شهور' });
  const c = r.json && r.json.contract ? H.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(r.json.contract) : null;
  N.ok(c && /سعر تقديري من خطة النقل/.test(Object.values(c).join(' | ')), 'سطر «سعر تقديري من خطة النقل» على العقد', c ? JSON.stringify(c).slice(0, 180) : show(r));
  N.done();
})();
