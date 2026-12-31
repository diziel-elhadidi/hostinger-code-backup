'use strict';
// ============================================================================
// test/credit-limit-admin-screen.test.js — CREDIT-LIMIT-ADMIN-SCREEN
//   البند بيطلب: حد ائتماني لعميل محدد من داخل النظام + تسجيل مين غيّر الحد وامتى.
//   الحماية موجودة في الكود (server.js:562-570): التغيير لمدير النظام بس، وكل تغيير بيتسجّل
//   `credit_change` بـ from/to/at والمستخدم. التيست ده بيثبت الحماية الحالية — **مفيش فشل-أول**.
//   الجزء البصري (شاشة مخصصة) موجود ضمن فورم الطرف العام للحقول المالية.
//   node test/credit-limit-admin-screen.test.js
// ============================================================================
const H = require('./_evharness').boot('crlimit');
const D = H.D;

(async () => {
  H.ins('parties', { code: 'CL-CRL', name: 'عميل الحد', type: 'عميل مباشر', tax_class: 'شركة', credit_limit: 50000 });
  const audits = () => { try { return D.db.prepare("SELECT user, code, detail FROM audit WHERE action='credit_change' ORDER BY at DESC").all(); } catch (e) { return []; } };

  // ١) مدير النظام بيغيّر الحد ⇒ يتسجل مين وامتى ومن كام لكام
  const adm = H.user('adm-crl', 'admin');
  const r1 = await H.call('PUT', '/api/parties/CL-CRL', { cookie: H.sess(adm), body: { credit_limit: 80000 } });
  H.ok('١) مدير النظام يقدر يغيّر الحد', r1.status === 200, r1.status + ' · ' + String(r1.body).slice(0, 180));
  const a1 = audits();
  H.ok('١) اتسجل سطر credit_change', a1.length === 1, JSON.stringify(a1));
  H.ok('١) السطر فيه من كام لكام', !!a1[0] && /50000/.test(String(a1[0].detail)) && /80000/.test(String(a1[0].detail)), a1[0] && a1[0].detail);
  H.ok('١) السطر فيه المستخدم', !!a1[0] && a1[0].user === 'adm-crl', a1[0] && a1[0].user);

  // ٢) دور تاني (مبيعات) ⇒ 403 ومفيش تغيير
  const sl = H.user('accmgr-crl', 'acc_mgr');
  const r2 = await H.call('PUT', '/api/parties/CL-CRL', { cookie: H.sess(sl), body: { credit_limit: 1000 } });
  H.ok('٢) غير المدير بياخد 403', r2.status === 403, r2.status + ' · ' + String(r2.body).slice(0, 180));
  const lim = D.db.prepare("SELECT credit_limit FROM parties WHERE code='CL-CRL'").get();
  H.ok('٢) الحد ما اتغيّرش', Number(lim.credit_limit) === 80000, JSON.stringify(lim));
  H.ok('٢) مفيش سطر تدقيق زيادة', audits().length === 1, String(audits().length));

  // ٣) نفس القيمة ⇒ مفيش سطر تدقيق (مش ضوضاء)
  const r3 = await H.call('PUT', '/api/parties/CL-CRL', { cookie: H.sess(adm), body: { credit_limit: 80000 } });
  H.ok('٣) نفس القيمة بتعدي من غير سطر', r3.status === 200 && audits().length === 1, r3.status + ' · ' + String(audits().length));

  process.exit(H.done('credit-limit-admin-screen'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
