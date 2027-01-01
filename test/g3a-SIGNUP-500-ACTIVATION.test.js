'use strict';
// SIGNUP-500-ACTIVATION — التسجيل مابيرجعش ٥٠٠ لما التطبيق يبعت مرفقات (attachments.name)،
// وقبول الطلب مابيحصلش قبل الشروط الإجبارية.
const N = require('./_named')('SIGNUP-500-ACTIVATION');
const H = require('./_evharness').boot('g3a-signup');
(async () => {
  const body = { kind: 'client', name: 'محمد التسجيل', phone: '01000000021', password: 'secret123', client_class: 'فرد', national_id: '29001011234516', accept_terms: true, email: 'act1@example.com',
    attachments: [{ name: 'national_id.jpg', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }] };
  const r = await H.call('POST', '/api/signup', { body });
  N.ok(r.status !== 500, 'التسجيل بمرفقات مابيرجعش ٥٠٠', r.status + ' ' + r.body.slice(0, 240));
  N.ok(r.status === 200 || r.status === 400, 'رد مفهوم (200 أو 400 برسالة)', r.status + ' ' + r.body.slice(0, 200));
  const body2 = Object.assign({}, body, { phone: '01000000022', email: 'act2@example.com', attachments: [{ name: 'a.jpg' }, { name: null }] });
  const r2 = await H.call('POST', '/api/signup', { body: body2 });
  N.ok(r2.status !== 500, 'مرفق من غير بيانات مابيكسرش التسجيل', r2.status + ' ' + r2.body.slice(0, 240));
  const pending = H.D.db.prepare("SELECT COUNT(*) c FROM signups WHERE status NOT IN ('مرفوض','ملغي')").get().c;
  N.ok(pending >= 1, 'طلب التسجيل اتسجل للاعتماد', pending);
  N.done();
})();
