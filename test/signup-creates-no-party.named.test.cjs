'use strict';
// SIGNUP-CREATES-NO-PARTY: التسجيل من /api/signup لازم يعمل الطرف ويربطه بالحساب وقت التسجيل، مش وقت الاعتماد.
const N = require('./_named')('SIGNUP-CREATES-NO-PARTY');
const H = require('./_evharness').boot('named-signup');
(async () => {
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل جديد للاختبار', phone: '01012345677', password: 'Named!pass-1234567890', email: 'named@example.test', client_class: 'فرد', accept_terms: true } });
  N.ok(r.status === 200, 'التسجيل نفسه نجح', r.status + ' ' + r.body.slice(0, 180));
  const u = H.db.prepare("SELECT party FROM users WHERE username='01012345677'").get();
  N.ok(u && u.party, 'المستخدم الجديد مربوط بطرف (users.party)', u);
  const p = u && u.party ? H.db.prepare('SELECT approval FROM parties WHERE code=?').get(u.party) : null;
  N.ok(p && p.approval === 'بانتظار الموافقة', 'الطرف «بانتظار الموافقة» لحد الاعتماد', p);
  N.done();
})();
