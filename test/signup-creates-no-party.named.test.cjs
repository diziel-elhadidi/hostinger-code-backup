'use strict';
// SIGNUP-CREATES-NO-PARTY: التسجيل من /api/signup لازم يعمل الطرف ويربطه بالحساب وقت التسجيل، مش وقت الاعتماد.
const N = require('./_named')('SIGNUP-CREATES-NO-PARTY');
const H = require('./_evharness').boot('named-signup');
(async () => {
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل جديد للاختبار', phone: '01012345677', password: 'Named!pass-1234567890', email: 'named@example.test', client_class: 'فرد', national_id: '29001011234529', accept_terms: true } });
  N.ok(r.status === 200, 'التسجيل نفسه نجح', r.status + ' ' + r.body.slice(0, 180));
  const u = H.db.prepare("SELECT party FROM users WHERE username='01012345677'").get();
  N.ok(u && u.party, 'المستخدم الجديد مربوط بطرف (users.party)', u);
  // ٢٨ ديسمبر ٢٠٢٦: هارنس _named بيكتب ملف .drill ⇒ isTestEnv()=true ⇒ كل صف بيتوسم is_test=1،
  // وقراءة db.js بتفلتر صفوف التيست (زي المنتج بالحرف). فالفحص بيقرا صفه من ملف القاعدة مباشرة.
  const path = require('node:path'), { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
  const p = u && u.party ? raw.prepare('SELECT approval, is_test FROM parties WHERE code=?').get(u.party) : null;
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد عبر main، مسجّل ٢٩ ديسمبر — PENDING-BUT-CAN-ORDER): الطرف بيفضل «بانتظار الموافقة».
  // التيست القديم كان بيتوقع «معتمد» — ده كان outdated؛ القرار: الافتراضي بانتظار الموافقة (approval.js).
  N.ok(p && p.approval === 'بانتظار الموافقة', 'الطرف «بانتظار الموافقة» من لحظة التسجيل (قرار ١٢٢٧)', p);
  N.done();
})();
