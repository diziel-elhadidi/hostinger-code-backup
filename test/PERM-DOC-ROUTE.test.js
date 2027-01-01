'use strict';
// test/PERM-DOC-ROUTE.test.js — قسم توثيق الصلاحيات داخل النظام فعلاً (مش وحدة معزولة).
// بيثبت إن الراوت مركّب على السيرفر الحقيقي، ومقفول صح: الداخلي للإدارة، والخارجي لأي حساب مسجّل.
//
//   node test/PERM-DOC-ROUTE.test.js
const H = require('./_evharness').boot('permdoc');

(async () => {
  const adminId = H.user('docadmin', 'admin');
  const salesId = H.user('docsales', 'sales');
  const acc = H.sess(adminId), sal = H.sess(salesId);

  const a1 = await H.call('GET', '/api/permissions/doc?view=internal', { cookie: acc });
  H.ok('PERM-DOC-ROUTE: المالك/الأدمن بيفتح النسخة الداخلية', a1.status === 200 && String(a1.body).includes('دليل الصلاحيات'), a1.status);

  const s1 = await H.call('GET', '/api/permissions/doc?view=internal', { cookie: sal });
  H.ok('PERM-DOC-ROUTE: حساب المبيعات على النسخة الداخلية ٤٠٣', s1.status === 403, s1.status);

  const s2 = await H.call('GET', '/api/permissions/doc?view=external', { cookie: sal });
  H.ok('PERM-DOC-ROUTE: حساب المبيعات بيفتح النسخة الخارجية', s2.status === 200 && String(s2.body).includes('دليل الصلاحيات'), s2.status);

  const n1 = await H.call('GET', '/api/permissions/doc?view=external', {});
  H.ok('PERM-DOC-ROUTE: من غير تسجيل دخول ٤٠١', n1.status === 401, n1.status);

  const j1 = await H.call('GET', '/api/permissions/doc?view=external&format=json', { cookie: sal });
  let j = null; try { j = JSON.parse(j1.body); } catch (e) { j = null; }
  H.ok('PERM-DOC-ROUTE: نسخة JSON فيها صفوف صلاحيات', j1.status === 200 && j && Array.isArray(j.rows) && j.rows.length > 100, j && j.rows && j.rows.length);

  const j2 = await H.call('GET', '/api/permissions/doc?view=external&format=json', { cookie: sal });
  let k = null; try { k = JSON.parse(j2.body); } catch (e) { k = null; }
  H.ok('PERM-DOC-ROUTE: نسخة JSON الخارجية مفيهاش مصدر الكود ولا أرقام التشغيل', k && k.counts === undefined && k.rows.every((r) => r.src === undefined), k && Object.keys(k));

  // الشاشة القديمة لمصفوفة الصلاحيات لسه شغالة (ما اتكسرتش بالتوحيد)
  const m = await H.call('GET', '/api/permissions', { cookie: acc });
  H.ok('PERM-DOC-ROUTE: /api/permissions (مصفوفة الحسابات) لسه بيرد', m.status === 200, m.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
