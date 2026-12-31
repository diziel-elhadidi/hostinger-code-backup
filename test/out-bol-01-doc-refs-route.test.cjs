'use strict';
// OUT-BOL-01 (سلوك) — مسار أرقام مستندات النقلة: /api/operations/<code>/doc-refs
//   • تعديل الأرقام ⇒ القيمة في القاعدة + صف تدقيق operation_doc_refs.
//   • حقل بره القايمة (whitelist) ⇒ مابيتكتبش، وأي مبلغ على النقلة مايتلمسش.
//   • مفيش تغيير ⇒ 400 · نقلة مش موجودة ⇒ 404.
const N = require('./_named')('OUT-BOL-01');
const H = require('./_evharness').boot('outbol01route');
(async () => {
  const owner = H.user('bolrefs', 'admin', { is_owner: 1 });
  const ck = H.sess(owner);
  H.ins('operations', { code: 'OP-DR-1', status: 'جديد', client: 'CL-1', c_rate: 5000 });

  const r1 = await H.call('POST', '/api/operations/OP-DR-1/doc-refs', { cookie: ck, body: { client_bol_no: 'CLB-1', contractor_name: 'مقاول النيل', contractor_bol_no: 'CNB-1' } });
  N.ok(r1.status === 200, 'تعديل أرقام المستندات بيرجع 200', r1.status + ' ' + String(r1.body).slice(0, 160));
  const row = H.db.prepare("SELECT client_bol_no, contractor_name, contractor_bol_no FROM operations WHERE code='OP-DR-1'").get();
  N.ok(row && row.client_bol_no === 'CLB-1', 'رقم بوليصة العميل اتكتب في القاعدة', JSON.stringify(row));
  N.ok(row && row.contractor_name === 'مقاول النيل', 'اسم المقاول اتكتب', JSON.stringify(row));
  N.ok(row && row.contractor_bol_no === 'CNB-1', 'رقم بوليصة المقاول اتكتب', JSON.stringify(row));
  const au = H.db.prepare("SELECT action, code, detail FROM audit WHERE action='operation_doc_refs' ORDER BY id DESC LIMIT 1").get();
  N.ok(!!au && au.code === 'OP-DR-1', 'صف تدقيق operation_doc_refs اتكتب بالكود', JSON.stringify(au));
  N.ok(!!au && /CLB-1/.test(String(au.detail || '')), 'التدقيق فيه القيمة الجديدة', String(au && au.detail).slice(0, 120));

  // whitelist: حقل بره القايمة + محاولة تغيير سعر
  const r2 = await H.call('POST', '/api/operations/OP-DR-1/doc-refs', { cookie: ck, body: { client_bol_no: 'CLB-2', c_rate: 999999, status: 'ملغي' } });
  N.ok(r2.status === 200, 'تعديل رقم البوليصة مع حقول زيادة بيرجع 200', r2.status);
  const row2 = H.db.prepare("SELECT client_bol_no, c_rate, status FROM operations WHERE code='OP-DR-1'").get();
  N.ok(row2 && row2.client_bol_no === 'CLB-2', 'رقم البوليصة اتحدّث', JSON.stringify(row2));
  N.ok(row2 && +row2.c_rate === 5000, 'السعر ما اتلمسش (whitelist)', JSON.stringify(row2));
  N.ok(row2 && row2.status === 'جديد', 'الحالة ما اتلمستش (whitelist)', JSON.stringify(row2));

  // مفيش تغيير ⇒ 400
  const r3 = await H.call('POST', '/api/operations/OP-DR-1/doc-refs', { cookie: ck, body: { client_bol_no: 'CLB-2' } });
  N.ok(r3.status === 400, 'طلب من غير أي تغيير = 400', r3.status);

  // نقلة مش موجودة ⇒ 404
  const r4 = await H.call('POST', '/api/operations/OP-NOPE/doc-refs', { cookie: ck, body: { client_bol_no: 'X' } });
  N.ok(r4.status === 404, 'نقلة مش موجودة = 404', r4.status);

  // من غير تسجيل دخول ⇒ 403
  const r5 = await H.call('POST', '/api/operations/OP-DR-1/doc-refs', { body: { client_bol_no: 'Z' } });
  N.ok(r5.status === 403 || r5.status === 401, 'من غير جلسة = مرفوض', r5.status);

  N.done();
})();
