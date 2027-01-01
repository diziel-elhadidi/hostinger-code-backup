'use strict';
// ١ يناير ٢٠٢٧: كان بيسجل من غير إيميل · القرار ٣١ ديسمبر خلّى الإيميل إجباري — اتظبط على القرار الحالي.
// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-AUTO-APPROVAL-ON-SIGNUP (قرار محمد):
// العميل الجديد بيدخل على طول من غير انتظار — مفيش «الحساب موقوف» ومفيش قعدة على شاشة «مستني الموافقة».
// ملاحظة مهمة: قرار لاحق في نفس اليوم (PENDING-BUT-CAN-ORDER) ساب سجل التسجيل «بانتظار المراجعة» واعتماد الطرف
//   «بانتظار الموافقة» — يعني الفتح معناه «دخول فوري»، مش «اعتماد مكتوب». التيست بيقيس اللي بيتحقق فعلًا: الدخول.
const path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('CLIENT-AUTO-APPROVAL-ON-SIGNUP');
const H = require('./_evharness').boot('autoappr');
(async () => {
  const phone = '01001119801';
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل تلقائي', phone, email: 'auto.approval@ex.com', password: 'secret123', client_class: 'فرد', national_id: '29001011234501', accept_terms: true } });
  N.ok(r.status === 200, '١) التسجيل بينجح', r.status + ' ' + String(r.body).slice(0, 120));
  const u = H.db.prepare('SELECT id,role,party,active FROM users WHERE phone=?').get(phone) || {};
  N.ok(u.role === 'portal' && Number(u.active) === 1, '٢) الحساب بقى portal ونشط فورًا', JSON.stringify(u));
  const s = H.db.prepare('SELECT status FROM signups WHERE user_id=?').get(u.id) || {};
  N.ok(String(s.status) === 'بانتظار المراجعة', '٣) سجل التسجيل بيفضل «بانتظار المراجعة» (قرار PENDING-BUT-CAN-ORDER) — الدخول هو اللي مفتوح', String(s.status));
  const p = H.D.withTest(() => H.db.prepare('SELECT code,status,approval FROM parties WHERE code=?').get(u.party)) || {};
  N.ok(String(p.approval) === 'بانتظار الموافقة', '٤) اعتماد الطرف بيفضل «بانتظار الموافقة» — مفيش اعتماد مكتوب تلقائي', String(p.approval));
  N.ok(String(p.status) === 'نشط', '٥) الطرف حالته «نشط» — مش «موقوف» (ده معنى الفتح التلقائي)', String(p.status));
  const PT = require(path.join(ROOT, 'portal')), OB = require(path.join(ROOT, 'onboard'));
  const urow = H.db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
  N.ok(!(PT.loginBlockReason(urow) || OB.loginBlockReason(urow)), '٦) مفيش حاجز دخول على الحساب الجديد');
  const meta = await H.call('GET', '/api/meta', { cookie: H.sess(u.id) });
  N.ok(meta.status === 200 && meta.json && meta.json.portal, '٧) الجلسة بتفتح على بوابة الطرف (/api/meta portal)', meta.status);
  N.done();
})();
