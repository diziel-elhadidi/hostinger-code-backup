'use strict';
// test/attach-kinds.test.js — ٢٢ ديسمبر ٢٠٢٦
// POST /api/attachments كان بيرجّع ٤٠٠ KIND_NOT_ALLOWED لأنواع مستندات بيطلبها docscore نفسه
// («إثبات ملكية» · «توكيل» · «صورة العربية — أمامي») — البوابة كانت بتطلب مستندات مستحيل رفعها.
const H = require('./_evharness').boot('akinds');
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');

(async () => {
  const u = H.user('qa-ak-admin', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  H.ins('trucks', { code: 'TRK-A1', plate: 'A-1', status: 'نشط' });
  // الرفع من المكتب بقى محتاج سبب مكتوب (٣ حروف على الأقل) — البند ده بيقيس أنواع المستندات مش السبب، فبنبعت سبب صريح.
  const up = (kind) => H.call('POST', '/api/attachments', { cookie: ck, body: { entity: 'trucks', code: 'TRK-A1', kind, name: 'doc.pdf', data: PDF, reason: 'رفع مستند ناقص — مراجعة توثيق العربية' } });

  for (const k of ['إثبات ملكية', 'توكيل', 'صورة العربية — أمامي']) {
    const r = await up(k);
    H.ok('رفع «' + k + '» → ٢٠٠', r.status === 200, 'status ' + r.status + ' ' + String(r.body).slice(0, 120));
  }
  const bad = await up('نوع مخترع');
  H.ok('نوع مخترع → ٤٠٠ KIND_NOT_ALLOWED', bad.status === 400 && /KIND_NOT_ALLOWED|غير معروف/.test(String(bad.body)), 'status ' + bad.status + ' ' + String(bad.body).slice(0, 120));
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
