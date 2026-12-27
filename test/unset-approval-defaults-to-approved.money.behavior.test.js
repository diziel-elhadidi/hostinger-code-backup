'use strict';
// ============================================================================
// test/unset-approval-defaults-to-approved.money.behavior.test.js
// UNSET-APPROVAL-DEFAULTS-TO-APPROVED — دليل سلوكي من الراوت
//
// العيب: مسارات إنشاء بتعمل D.insert مباشرة من غير prepare()/stampNew، فالسجل بيطلع
// approval فاضي ⇒ approvalstate يقراه «معتمد» ⇒ مستحقاته تتحسب بلا موافقة بشر.
// الإصلاح (022fb4b5): المسارات الستة بقت تكتب approval: 'بانتظار الموافقة' وقت الإنشاء.
//
// التيست بيكلم الراوت الحقيقي: POST /api/portal/contracts/<id>/order بجلسة عميل،
// وبعدها بيقرا الطلب اللي اتعمل ويتأكد إن الاعتماد مش فاضي وإنه مش مستحق.
//   (أ) الطلب بيتعمل ٢٠٠ وبيرجع كود
//   (ب) الطلب الجديد approval = «بانتظار الموافقة» (مش فاضي)
//   (ج) approvalstate.dueOf على الصف = false (مفيش فلوس تستحق قبل الموافقة)
// ============================================================================
const H = require('./_evharness').boot('unsetapproval-money');
const D = H.D;
const AS = require('../approvalstate');

const now = D.now();
H.ins('parties', { code: 'CL-U1', type: 'عميل مباشر', client_class: 'فرد', name: 'عميل عقد', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
// ورق العميل مرفوع ومعتمد (بوابة المستندات قبل أي طلب نقل)
H.ins('attachments', { entity: 'parties', ref_code: 'CL-U1', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', stored: 'x', size: 1, created_at: now });
const cid = H.ins('client_contracts', {
  party_code: 'CL-U1', kind: 'open', trucks_count: 1, from_place: 'القاهرة', to_place: 'أسيوط',
  cargo: 'حديد', status: 'متسعّر', price: 15000, price_cur: 'جنيه', created_at: now,
});

// فيكستشر متأكد (تحذير ٢٧ ديسمبر): الصفوف موجودة فعلًا قبل أي قياس
const fxCount = (t, w) => D.db.prepare('SELECT COUNT(*) n FROM ' + t + (w ? ' WHERE ' + w : '')).get().n;
H.ok(fxCount('parties', "code='CL-U1'") === 1, 'فيكستشر: العميل موجود', fxCount('parties'));
H.ok(fxCount('client_contracts', 'id=' + cid) === 1, 'فيكستشر: العقد المتسعّر موجود', fxCount('client_contracts'));
H.ok(fxCount('attachments', "entity='parties' AND ref_code='CL-U1'") === 1, 'فيكستشر: ورق العميل المعتمد موجود', fxCount('attachments'));
const cli = H.user('u_client', 'portal', { party: 'CL-U1', perms: JSON.stringify({ owner: true }) });
const cookie = H.sess(cli);

(async () => {
  const r = await H.call('POST', '/api/portal/contracts/' + cid + '/order', { cookie, body: { tons: 20 } });
  H.ok(r.status === 200, '(أ) طلب نقلة من العقد بيرد ٢٠٠', r.status + ' · ' + String(r.body).slice(0, 200));
  const code = r.json && r.json.code;
  H.ok(!!code, '(أ) الرد فيه كود الطلب', r.json && JSON.stringify(r.json).slice(0, 160));

  const row = code ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(code)) : null;
  H.ok(!!row, '(ب) الطلب اتكتب في القاعدة', String(code));
  H.ok(!!row && String(row.approval || '').trim() === 'بانتظار الموافقة', '(ب) الطلب الجديد اعتماده «بانتظار الموافقة» مش فاضي', row && JSON.stringify(String(row.approval || '')));
  H.ok(!!row && AS.dueOf(row) === false, '(ج) الطلب الجديد مش مستحق (مفيش فلوس قبل الموافقة)', row && String(AS.dueOf(row)));

  H.done();
})();
