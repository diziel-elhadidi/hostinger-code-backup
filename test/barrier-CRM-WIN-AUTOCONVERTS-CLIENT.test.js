'use strict';
// ============================================================================
// test/barrier-CRM-WIN-AUTOCONVERTS-CLIENT.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب (من المفتش): مجرد ما مرحلة الليد تبقى «تم الفوز» بيتخلق عميل تلقائي،
//   من غير عرض سعر ومن غير خطوة تحويل. المطلوب: الفوز يسجّل المرحلة بس، والتحويل يبقى بقرار.
//   الفحص على راوت التعديل الحقيقي (PUT /api/leads/<code>) بحساب مبيعات.
//   node test/barrier-CRM-WIN-AUTOCONVERTS-CLIENT.test.js
// ============================================================================
const B = require('./_barrier').boot('crm-win');
const T = require('./_barrier').harness('CRM-WIN-AUTOCONVERTS-CLIENT');

B.ins('parties', { code: 'SL-1', name: 'موظف مبيعات', type: 'موظف', status: 'نشط' });
const uid = B.user('EM-009', 'sales', { employee: 'EM-009' });
const ck = 'sid=' + B.sess(uid);
B.ins('leads', { code: 'LD-0001', name: 'شركة ليد', phone: '01000009711', stage: 'قيد التفاوض', sales_emp: 'EM-009' });

const partiesBefore = B.D.db.prepare('SELECT count(*) c FROM parties').get().c;

(async () => {
  // (١) الفوز من غير تحويل ⇒ مرفوض، ومفيش عميل جديد
  const r = await B.call('PUT', '/api/leads/LD-0001', { cookie: ck, body: { stage: 'تم الفوز' } });
  T.ok(r.status === 400, '١ · «تم الفوز» لوحدها ⇒ ٤٠٠ مش تحويل صامت', r.status + ' ' + String(r.body).slice(0, 160));
  T.ok(/تحويل إلى عميل|convert/.test(String(r.body)), '١ · والرسالة بتقول استخدم زر التحويل', String(r.body).slice(0, 120));
  const partiesAfter = B.D.db.prepare('SELECT count(*) c FROM parties').get().c;
  T.ok(partiesAfter === partiesBefore, '١ · ومفيش صف عميل اتعمل', { before: partiesBefore, after: partiesAfter });
  const ld1 = B.D.db.prepare("SELECT client, stage FROM leads WHERE code='LD-0001'").get() || {};
  T.ok(!ld1.client, '١ · والليد لسه مش مربوط بعميل', ld1.client);
  T.ok(ld1.stage !== 'تم الفوز', '١ · والمرحلة ما اتغيّرتش', ld1.stage);

  // (٢) التحويل بقرار صريح ⇒ عميل بيتعمل والمرحلة تبقى «تم الفوز»
  const r2 = await B.call('PUT', '/api/leads/LD-0001', { cookie: ck, body: { stage: 'تم الفوز', convert: true, client_type: 'عميل مباشر' } });
  T.ok(r2.status === 200, '٢ · التحويل الصريح ⇒ ٢٠٠', r2.status + ' ' + String(r2.body).slice(0, 160));
  const ld2 = B.D.db.prepare("SELECT client, stage FROM leads WHERE code='LD-0001'").get() || {};
  T.ok(!!ld2.client, '٢ · والليد بقى مربوط بعميل', ld2.client);
  T.ok(ld2.stage === 'تم الفوز', '٢ · والمرحلة «تم الفوز»', ld2.stage);
  const pt = ld2.client ? B.D.db.prepare('SELECT * FROM parties WHERE code=?').get(ld2.client) : null;
  T.ok(pt && String(pt.name) === 'شركة ليد', '٢ · والعميل اتعمل ببيانات الليد', pt && pt.name);
  T.ok(pt && String(pt.type) === 'عميل مباشر', '٢ · وبنوع «عميل مباشر» اللي اتبعت', pt && pt.type);

  // (٣) الراوت المخصص للتحويل لسه شغال
  B.ins('leads', { code: 'LD-0002', name: 'شركة تانية', phone: '01000009722', stage: 'قيد التفاوض', sales_emp: 'EM-009' });
  const r3 = await B.call('POST', '/api/leads/LD-0002/convert', { cookie: ck, body: { type: 'عميل مباشر' } });
  T.ok(r3.status === 200, '٣ · زر «تحويل إلى عميل» شغال', r3.status + ' ' + String(r3.body).slice(0, 160));

  T.done();
})();
