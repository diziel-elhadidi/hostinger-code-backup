'use strict';
// test/perm-by-role-full.test.js — PERM-BY-ROLE-FULL (2026-12-25)
//
// البند في الشيت: «roles.js فيه gateRole/gateOn ومحدش بيناديهم (٠ إشارة في server.js)».
// القياس: التشخيص **قديم**. البوابة متوصّلة في ٣ مواضع:
//   server.js:346 و:348 (شاشات الكيانات: read/can بتمشي على RL.gateRole)
//   server.js:4083 (قرار القراءة/الكتابة على الكيان) و server.js:3732 (roles.allows)
// والتيست ده بيثبت السلوك من الآخر: نفس الحساب ونفس الطلب، والإعداد مقفول وشغّال.
//
// ملاحظة أمانة (مش عيب حي، لكن يستاهل يتسجل): السطر 4084 (فحص الكتابة) لسه بيفحص `u.role`
// مش `RL.gateRole(u)`. مفيش دور قائد (sales_mgr/ops_mgr/acc_mgr/fleet_mgr) بيوصل للسطر ده
// وهو مش مسموح: إما بيمسكه فحص القراءة في 4083 الأول، أو دوره المحوَّل مش في قوايم الكتابة.
// لو حد بعد كده ضاف دور قائد في read كيان من غير ما يضيفه في create/update، الإعداد هيتخطّى هناك.
//
//   node test/perm-by-role-full.test.js

const H = require('./_evharness').boot('permrolefull');
const R = require('../roles');
const D = require('../db');

(async () => {
  H.ok('PERM-BY-ROLE-FULL: gateOn مقفول افتراضيًا', R.gateOn() === false);

  const leadId = H.user('leadmgr', 'sales_mgr');
  const cookie = H.sess(leadId);
  const row = D.db.prepare('SELECT username, role FROM users WHERE id=?').get(leadId);
  H.ok('PERM-BY-ROLE-FULL: الدور المخزَّن في users هو sales_mgr', String(row.role) === 'sales_mgr', row && row.role);

  const u = { id: leadId, username: 'leadmgr', role: 'sales', role_full: 'sales_mgr', lead: true };
  H.ok('PERM-BY-ROLE-FULL: gateRole والإعداد مقفول بيرجّع الدور المحوَّل (sales)', R.gateRole(u, false) === 'sales', R.gateRole(u, false));
  H.ok('PERM-BY-ROLE-FULL: gateRole والإعداد شغّال بيرجّع الدور الكامل (sales_mgr)', R.gateRole(u, true) === 'sales_mgr', R.gateRole(u, true));

  // ١) الإعداد مقفول: القراءة والكتابة الاتنين مش محجوبين (السلوك القديم زي ما هو)
  let g = await H.call('GET', '/api/offers?limit=1', { cookie });
  let w = await H.call('POST', '/api/offers', { cookie, body: {} });
  H.ok('PERM-BY-ROLE-FULL: الإعداد مقفول — القراءة مش 403', g.status !== 403, g.status);
  H.ok('PERM-BY-ROLE-FULL: الإعداد مقفول — الكتابة مش 403', w.status !== 403, w.status);

  // ٢) الإعداد شغّال: القراءة والكتابة بنفس البوابة — مدير القسم بدوره الكامل
  D.setSetting('perm_by_role_full', true);
  H.ok('PERM-BY-ROLE-FULL: gateOn بقى true بعد الحفظ', R.gateOn() === true);
  g = await H.call('GET', '/api/offers?limit=1', { cookie });
  w = await H.call('POST', '/api/offers', { cookie, body: {} });
  H.ok('PERM-BY-ROLE-FULL: الإعداد شغّال — القراءة محجوبة (الدور الكامل مش في قايمة القراءة)', g.status === 403, g.status);
  H.ok('PERM-BY-ROLE-FULL: الإعداد شغّال — الكتابة محجوبة بنفس البوابة (كانت بتعدّي بدور sales)', w.status === 403, w.status);
  H.ok('PERM-BY-ROLE-FULL: قرار القراءة وقرار الكتابة بقوا متساويين', (g.status === 403) === (w.status === 403), { read: g.status, write: w.status });

  // ٣) حد عادي (sales) لسه شغّال زي ما هو — الإعداد مش بيقفل الناس العادية
  const salesId = H.user('salesone', 'sales');
  const cookie2 = H.sess(salesId);
  const w2 = await H.call('POST', '/api/offers', { cookie: cookie2, body: {} });
  H.ok('PERM-BY-ROLE-FULL: حساب sales عادي لسه بيعدّي البوابة والإعداد شغّال', w2.status !== 403, w2.status);

  // ٤) المدير بدور غير معروف مش بقى «حساب نظام»: role_full غير معروف = صفر صلاحية
  // القاعدة (roles.js): غير معروف = لا role_full ولا role في القايمة المعروفة
  H.ok('PERM-BY-ROLE-FULL: دور غير معروف بيبقى isUnknown', R.isUnknown({ id: 999, username: 'x', role: 'sales_whatever' }) === true);
  H.ok('PERM-BY-ROLE-FULL: role_full مجهول ودور معروف = مش isUnknown (الدور المحوَّل بيحكم)', R.isUnknown({ id: 997, username: 'z', role: 'sales', role_full: 'sales_whatever' }) === false);
  H.ok('PERM-BY-ROLE-FULL: sales_mgr معروف', R.isUnknown({ id: 998, username: 'y', role: 'sales', role_full: 'sales_mgr' }) === false);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.message)); process.exitCode = 1; process.exit(1); });
