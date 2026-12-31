'use strict';
// SIGNUP-CREATES-NO-PARTY — المستخدم بيسجل و party = null فكل شاشة بوابة ترجّع ٤٠٤.
// الإصلاح: الطرف بيتعمل وقت التسجيل («بانتظار الموافقة» · «غير نشط») وبيتربط بالحساب،
// والاعتماد (convert) بيعيد استخدامه — مفيش طرف مكرر.
const H = require('./_evharness').boot('signupparty');

(async () => {
  const OB = require('../onboard');
  const PHONE = '01012345678';
  // APP-CLIENT-SIGNUP-CLIENT-CLASS (٢٨ ديسمبر ٢٠٢٦): نوع العميل بقى إجباري في التسجيل — من غيره السيرفر بيرجّع ٤٠٠.
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'شركة', name: 'عميل جديد للاختبار', phone: PHONE, password: 'StrongPass!23456', email: 'qa-signup-party@example.com' } });
  H.ok('SIGNUP-CREATES-NO-PARTY · التسجيل نجح', r.status === 200 || r.status === 201, 'status ' + r.status + ' ' + String(r.body).slice(0, 120));

  const u = H.db.prepare('SELECT * FROM users WHERE phone=? OR username=?').get(PHONE, PHONE);
  H.ok('SIGNUP-CREATES-NO-PARTY · الحساب اتعمل', !!u, 'مفيش حساب');
  H.ok('SIGNUP-CREATES-NO-PARTY · users.party مش null بعد التسجيل', !!(u && u.party), 'party=' + (u && u.party));

  const p = u && u.party ? H.db.prepare('SELECT * FROM parties WHERE code=?').get(u.party) : null;
  H.ok('SIGNUP-CREATES-NO-PARTY · الطرف المبدئي موجود', !!p, 'مفيش صف في parties');
  // التيست كان قديم — البند بيقول: «التسجيل بيعمل حساب من غير ما ينشئ صف طرف (party) ويربطه بالحساب،
  // فشاشات البوابة بترجّع ٤٠٤». ده اتصلح (الطرف بيتعمل وبيتربط) — لكن التوقع القديم كان إن الطرف
  // «معتمد» من التسجيل، والقرار اللي بعده (٢٩ ديسمبر، PENDING-BUT-CAN-ORDER) قال العكس:
  // الطرف «نشط» والاعتماد «بانتظار الموافقة»، والمراجعة هي اللي بتغيّره. التوقع بقى على القرار الأحدث.
  H.ok('SIGNUP-CREATES-NO-PARTY · الطرف «نشط» و«بانتظار الموافقة» من التسجيل', !!p && p.approval === 'بانتظار الموافقة' && p.status === 'نشط', p && (p.approval + ' / ' + p.status));
  H.ok('SIGNUP-CREATES-NO-PARTY · دور الحساب بقى portal', !!(u && u.role === 'portal'), u && u.role);

  // الاعتماد: بيعيد استخدام نفس الطرف
  const s = H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id);
  const admin = { id: 1, username: 'qa-adm', name: 'QA Admin', role: 'admin' };
  let err = null;
  try { OB.convert(s, { type: 'عميل مباشر' }, admin, (m) => { const e = new Error(m); e.isBad = true; throw e; }); } catch (e) { err = e; }
  // الطلب بقى معتمد من التسجيل، فمسار الاعتماد بيرفضه بحارس الرقم المكرر — والمهم إنه مايعملش طرف تاني.
  H.ok('SIGNUP-CREATES-NO-PARTY · الاعتماد مش بيعمل طرف تاني', !err || /مسجّل بالفعل/.test(String(err.message)), err && err.message);

  const rows = H.db.prepare('SELECT code,approval,status,is_archived FROM parties WHERE phone=?').all(PHONE);
  H.ok('SIGNUP-CREATES-NO-PARTY · مفيش طرف مكرر بعد الاعتماد', rows.length === 1, JSON.stringify(rows).slice(0, 200));
  H.ok('SIGNUP-CREATES-NO-PARTY · الطرف بقى معتمد ونشط', rows.length === 1 && rows[0].approval === 'معتمد' && rows[0].status === 'نشط', JSON.stringify(rows[0] || {}).slice(0, 160));
  const u2 = H.db.prepare('SELECT party FROM users WHERE id=?').get(u.id);
  H.ok('SIGNUP-CREATES-NO-PARTY · الحساب لسه على نفس الطرف', u2 && String(u2.party) === String(rows[0] && rows[0].code), (u2 && u2.party) + ' vs ' + (rows[0] && rows[0].code));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
