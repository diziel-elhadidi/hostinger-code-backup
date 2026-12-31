'use strict';
// test/p02-UJ-TRUCK-01-screen-opens.test.js — UJ-TRUCK-01 «فتح شاشة الإسناد»
// السيرفر الحقيقي في نفس العملية (server.emit('request')) + قاعدة schema.sql كاملة.
// بيثبت: شاشة الإسناد بتتخدم (assigngate.html = 200 HTML)، وتقرير البوابة بيرجع 200
// للدور المخوّل، و403 لغير المخوّل — يعني الشاشة بتفتح وبتقرا من الـAPI الحقيقي.
const H = require('./_evharness').boot('p02-truck01');

(async () => {
  H.ins('drivers', { code: 'DR-P02-1', name: 'سواق فحص', status: 'نشط' });

  const ops = H.user('p02-ops', 'operations', { email_verified: 1 });
  const ckO = H.sess(ops);
  const adm = H.user('p02-adm', 'admin', { email_verified: 1 });
  const ckA = H.sess(adm);
  const drv = H.user('p02-drv', 'driver', { email_verified: 1 });
  const ckD = H.sess(drv);

  // ١) الصفحة نفسها بتتخدم من السيرفر
  const page = await H.call('GET', '/assigngate.html', { cookie: ckO });
  H.ok(page.status === 200, '١) شاشة الإسناد بتفتح (assigngate.html = 200)', page.status);
  H.ok(/html/i.test(String(page.headers && page.headers['content-type'] || '')) || String(page.body || '').length > 500, '٢) الرد صفحة HTML حقيقية', String(page.body || '').length);

  // ٢) الـAPI اللي الشاشة بتنادي عليه — تقرير البوابة
  const rep = await H.call('GET', '/api/assign-gate/report', { cookie: ckO });
  H.ok(rep.status === 200, '٣) تقرير بوابة الإسناد بيرجع ٢٠٠ للموظف', rep.status + ' ' + String(rep.body || '').slice(0, 120));

  const repA = await H.call('GET', '/api/assign-gate/report?blocked=1', { cookie: ckA });
  H.ok(repA.status === 200, '٤) الأدمن بيقرا التقرير المحجوب', repA.status);

  // ١-ب) الزرع حقيقي: قراءة مباشرة من الجدول (مش بس من الرد) — قاعدة «الزرع قبل تحميل السيرفر»
  let row = null;
  try { row = require('../db').db.prepare("SELECT code FROM drivers WHERE code='DR-P02-1'").get(); } catch (e) { row = null; }
  H.ok(!!row, '١-ب) السواق اللي زرعته موجود فعلًا في جدول drivers (مش رد فاضي)', row);

  // ٣) فحص سائق واحد — نفس دالة البوابة
  const chk = await H.call('GET', '/api/assign-gate/check?driver=DR-P02-1', { cookie: ckO });
  H.ok(chk.status === 200 && chk.json && chk.json.driver === 'DR-P02-1', '٥) فحص سواق واحد بيرجع بياناته', chk.status + ' ' + JSON.stringify(chk.json || {}).slice(0, 160));

  // ٤) دور غير مخوّل ما يفتحش الشاشة
  const deny = await H.call('GET', '/api/assign-gate/report', { cookie: ckD });
  H.ok(deny.status === 403, '٦) السواق مايفتحش شاشة الإسناد (٤٠٣)', deny.status);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
