'use strict';
// test/p02-UJ-KA-11-approver.test.js — UJ-KA-11 «مين يعتمد شروط العميل الكبير»
//   القاعدة: طلب مراجعة السقف يطلبه الإدارة/المبيعات، والاعتماد لمعتمد الشروط (settings.ka.approver) أو الأدمن.
//   التيست بيشغّل السيرفر الحقيقي: يطلب المراجعة كمبيعات، يحاول يعتمدها كمبيعات (لازم 403)، ويعتمدها كأدمن (200).
const H = require('./_evharness').boot('p02-ka11');

(async () => {
  H.ins('parties', { code: 'CD-KA-1', name: 'عميل كبير', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', credit_limit: 10000, credit_days: 30 });
  const sales = H.user('p02-ka-sales', 'sales', { email_verified: 1 });
  const admin = H.user('p02-ka-admin', 'admin', { email_verified: 1 });
  const ckS = H.sess(sales), ckA = H.sess(admin);

  const req1 = await H.call('POST', '/api/ka/credit-review', { cookie: ckS, body: { party: 'CD-KA-1', new_limit: 50000, note: 'فحص P02' } });
  H.ok(req1.status === 200 && req1.json && req1.json.id, '١) المبيعات بيطلبوا مراجعة السقف', req1.status + ' ' + JSON.stringify(req1.json || {}).slice(0, 120));
  const id = req1.json && req1.json.id;

  const dec1 = await H.call('POST', '/api/ka/decide', { cookie: ckS, body: { id, approve: true } });
  H.ok(dec1.status === 403, '٢) المبيعات مايعتمدوش (٤٠٣)', dec1.status + ' ' + String(dec1.body || '').slice(0, 100));

  const dec2 = await H.call('POST', '/api/ka/decide', { cookie: ckA, body: { id, approve: true, note: 'موافقة' } });
  H.ok(dec2.status === 200 && dec2.json && dec2.json.status === 'معتمد', '٣) الأدمن/المعتمد بيعتمد', dec2.status + ' ' + JSON.stringify(dec2.json || {}).slice(0, 140));

  const D = require('../db');
  const p = D.db.prepare("SELECT credit_limit FROM parties WHERE code='CD-KA-1'").get();
  H.ok(p && Number(p.credit_limit) === 50000, '٤) حد الائتمان اتحدّث على العميل فعلًا', p && p.credit_limit);

  const dec3 = await H.call('POST', '/api/ka/decide', { cookie: ckA, body: { id, approve: true } });
  H.ok(dec3.status === 409 || dec3.status === 400, '٥) الاعتماد التاني مرفوض (اتحسم قبل كده)', dec3.status);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
