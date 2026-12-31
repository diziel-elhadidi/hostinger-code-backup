'use strict';
// ============================================================================
// test/SIGNUP-INSERT-UNDEFINED.test.js — SIGNUP-INSERT-UNDEFINED (٣١ ديسمبر ٢٠٢٦)
//   العيب: `onboard.js:116` كان بيبعت `client_class`/`national_id` بـundefined، و`db.js` كان بيرمي
//   DINSERT-BAD-VALUE على undefined ⇒ تسجيل الموردين دايمًا ٥٠٠، وتسجيل العميل ٥٠٠ كمان
//   (national_id undefined). الحارس لازم يفضل شغال على الأنواع الغلط الحقيقية.
// ============================================================================
const H = require('./_evharness').boot('signup-undefined');
(async () => {
  const T = H.ok;
  // ١) D.insert بقيمة undefined — المفروض تتحول null ومترميش
  let okUndef = false, errUndef = '';
  try { const c = H.D.insert('parties', { name: 'طرف undefined', type: 'مورد', status: 'غير نشط', client_class: undefined, national_id: undefined, notes: null }, 'probe'); okUndef = !!c; }
  catch (e) { errUndef = e.code || e.message; }
  T('١) D.insert بقيمة undefined مبيرميش (بقت null)', okUndef, errUndef);

  // ٢) الحارس مضعضّعش — array لسه بيرمي
  let threw = false, code = '';
  try { H.D.insert('parties', { name: 'طرف array', type: 'مورد', status: 'غير نشط', notes: ['x'] }, 'probe'); }
  catch (e) { threw = true; code = e.code || ''; }
  T('٢) array لسه بيرمي DINSERT_BAD_VALUE', threw && code === 'DINSERT_BAD_VALUE', code);

  // ٣) تسجيل مورد حقيقي عبر الراوت
  const sup = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مورد تسجيل تجربة', phone: '01000009201', password: 'TestPass12345', email: 'qa.sup@diziel.eg', address: 'القاهرة', supplier_class: 'عام' } });
  T('٣) تسجيل مورد ⇒ ٢٠٠ (كان ٥٠٠)', sup.status === 200, sup.status + ' ' + String(sup.body).slice(0, 140));
  const ps = H.D.db.prepare("SELECT code,type FROM parties WHERE phone='01000009201'").get();
  T('٤) واتعمل له صف طرف', !!ps, JSON.stringify(ps));

  // ٥) تسجيل عميل بتصنيف
  const cl = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل تسجيل تجربة', phone: '01000009202', password: 'TestPass12345', email: 'qa.cl@diziel.eg', address: 'القاهرة', client_class: 'شركة' } });
  T('٥) تسجيل عميل ⇒ ٢٠٠ (كان ٥٠٠)', cl.status === 200, cl.status + ' ' + String(cl.body).slice(0, 140));
  const pc = H.D.db.prepare("SELECT code,client_class FROM parties WHERE phone='01000009202'").get();
  T('٦) والتصنيف محفوظ على الطرف', !!pc && String(pc.client_class) === 'شركة', JSON.stringify(pc));

  H.done();
})();
