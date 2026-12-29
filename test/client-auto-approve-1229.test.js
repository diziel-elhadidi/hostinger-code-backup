'use strict';
// CLIENT-AUTO-APPROVE (٢٩ ديسمبر ٢٠٢٦، قرار محمد عبر main): العميل الجديد بيتفتح على طول —
//   مفيش «قيد المراجعة» ومفيش «الحساب موقوف». الدليل: تسجيل عميل عبر /api/signup الحقيقي،
//   وبعده الدور portal والطرف «نشط/معتمد» ومفيش أي سبب يمنع الدخول.
const N = require('./_named')('CLIENT-AUTO-APPROVE');
const H = require('./_evharness').boot('cauto');
(async () => {
  const phone = '01000000977';
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل تلقائي', phone, password: 'secret123', client_class: 'فرد', accept_terms: true } });
  N.ok(r.status === 200, 'التسجيل رجع 200', r.status + ' ' + String(r.body).slice(0, 240));
  const row = H.db.prepare('SELECT id, role, party FROM users WHERE phone=?').get(phone) || {};
  N.ok(!!row.party, 'الحساب اتربط بطرف', String(row.party));
  N.ok(row.role === 'portal', 'الدور بقى portal (مش applicant)', String(row.role));
  const all = H.D.withTest(() => H.db.prepare('SELECT code, status, approval FROM parties WHERE phone=?').all(phone)) || [];
  const p = all.find((x) => x.code === String(row.party)) || all[0] || {};
  N.ok(all.length >= 1, 'فيه صف طرف واحد على الأقل للرقم', JSON.stringify(all).slice(0, 200));
  N.ok(p.status === 'نشط', 'الطرف حالته «نشط»', String(p.status));
  N.ok(p.approval === 'معتمد', 'الطرف اعتماده «معتمد»', String(p.approval));
  const s = H.db.prepare('SELECT status FROM signups WHERE user_id=?').get(row.id) || {};
  N.ok(s.status === 'معتمد', 'التسجيل حالته «معتمد»', String(s.status));
  const PT = require('../portal'), OB = require('../onboard');
  const urow = H.db.prepare('SELECT * FROM users WHERE id=?').get(row.id);
  const why = urow ? (PT.loginBlockReason(urow) || OB.loginBlockReason(urow)) : 'no user row';
  N.ok(!why, 'مفيش أي سبب يمنع الدخول (لا «موقوف» ولا «بانتظار المراجعة»)', String(why));
  N.done();
})();
