'use strict';
// CLIENT-PENDING-BUT-CAN-ORDER (٢٩ ديسمبر ٢٠٢٦، قرار محمد عبر main — بيلغي قرار «معتمد تلقائيًا»):
//   العميل الجديد: الدور portal فورًا، والطرف «نشط» لكن اعتماده «بانتظار الموافقة»، والتسجيل «بانتظار المراجعة».
//   المهم: الحساب بيدخل ويطلب وهو بانتظار المراجعة — مفيش «الحساب موقوف» ومفيش قفل دخول.
const N = require('./_named')('CLIENT-AUTO-APPROVE');
// SIGNUP-EMAIL-REQUIRED (31 Dec 2026): signup now demands an email, so the OTP sender needs a sink.
const _os = require('node:os');
process.env.DIZIEL_OTP_ECHO_FILE = require('node:path').join(_os.tmpdir(), 'dz-autoapprove-' + process.pid + '.log');
try { require('node:fs').writeFileSync(process.env.DIZIEL_OTP_ECHO_FILE, ''); } catch (e) { }
const H = require('./_evharness').boot('cauto');
(async () => {
  const phone = '01000000977';
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل تلقائي', phone, email: 'qa.autoapprove+' + Date.now() + '@diziel.com', password: 'secret123', client_class: 'فرد', national_id: '29001011234509', accept_terms: true } });
  N.ok(r.status === 200, 'التسجيل رجع 200', r.status + ' ' + String(r.body).slice(0, 240));
  const row = H.db.prepare('SELECT id, role, party FROM users WHERE phone=?').get(phone) || {};
  N.ok(!!row.party, 'الحساب اتربط بطرف', String(row.party));
  N.ok(row.role === 'portal', 'الدور بقى portal (مش applicant)', String(row.role));
  const all = H.D.withTest(() => H.db.prepare('SELECT code, status, approval FROM parties WHERE phone=?').all(phone)) || [];
  const p = all.find((x) => x.code === String(row.party)) || all[0] || {};
  N.ok(all.length >= 1, 'فيه صف طرف واحد على الأقل للرقم', JSON.stringify(all).slice(0, 200));
  N.ok(p.status === 'نشط', 'الطرف حالته «نشط»', String(p.status));
  N.ok(p.approval === 'بانتظار الموافقة', 'الطرف اعتماده «بانتظار الموافقة» (مش معتمد تلقائيًا)', String(p.approval));
  const s = H.db.prepare('SELECT status FROM signups WHERE user_id=?').get(row.id) || {};
  N.ok(s.status === 'بانتظار المراجعة', 'التسجيل حالته «بانتظار المراجعة» (زي ما التسجيل بيسجّله)', String(s.status));
  const PT = require('../portal'), OB = require('../onboard');
  const urow = H.db.prepare('SELECT * FROM users WHERE id=?').get(row.id);
  const why = urow ? (PT.loginBlockReason(urow) || OB.loginBlockReason(urow)) : 'no user row';
  N.ok(!why, 'مفيش أي سبب يمنع الدخول — العميل «بانتظار المراجعة» بيدخل ويطلب', String(why));
  N.done();
})();
