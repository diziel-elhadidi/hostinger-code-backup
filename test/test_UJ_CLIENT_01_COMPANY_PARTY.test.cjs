'use strict';
// test_UJ_CLIENT_01_COMPANY_PARTY — عميل «شركة»: تصنيفه لازم يتخزن ويتقرا
// العيب: onboard.js كان بيحفظ signups.client_class = 'فرد' بس، وأي شركة تتخزن NULL —
//   فسجل التسجيل (شاشة الاعتماد) وidverify مايعرفوش إن ده شركة، والتصنيف كان بيضيع.
// التيست ده بيفشل قبل الإصلاح (البند ٢) ويعدي بعده.
const H = require('./_evharness').boot('ujc01co');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  // ١) تسجيل شركة من نفس مسار الإنتاج (POST /api/signup) — مش SQL مباشر
  const r = await H.call('POST', '/api/signup', {
    body: { kind: 'client', client_class: 'شركة', name: 'شركة النيل للنقل', phone: '01055500001', email: 'co1@ex.com', password: 'pass123456', accept_terms: true },
  });
  ok(r.status === 200, '١) تسجيل عميل شركة بيرجع ٢٠٠', { s: r.status, j: r.json });
  if (r.status !== 200) { console.log('\n' + pass + ' pass · ' + fail + ' fail'); H.done(); process.exit(1); }

  const u = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01055500001');
  const s = u ? H.db.prepare('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id) : null;
  const p = u && u.party ? H.db.prepare('SELECT * FROM parties WHERE code=?').get(u.party) : null;

  // ٢) التصنيف على سجل التسجيل — ده اللي كان بيضيع (NULL)
  ok(s && s.client_class === 'شركة', '٢) signups.client_class = «شركة»', s && { client_class: s.client_class });

  // ٣) التصنيف على الطرف نفسه (مصدر الحقيقة في docreqs)
  ok(p && p.client_class === 'شركة', '٣) parties.client_class = «شركة»', p && { client_class: p.client_class });

  // ٤) نوع الطرف يفضل نوع عميل معروف — مفيش نوع «شركة» مخترع في parties.type
  ok(p && ['عميل مباشر', 'عميل باطن'].includes(String(p.type || '')), '٤) نوع الطرف نوع عميل معروف', p && { type: p.type });

  // ٥) المستندات المطلوبة للشركة بتتقرا من التصنيف
  const DQ = require('../docreqs');
  const req = DQ.requiredFor(p && p.client_class);
  ok(req.includes('السجل التجاري') && req.includes('البطاقة الضريبية'), '٥) الشركة مطلوب منها سجل تجاري + بطاقة ضريبية', { req });

  // ٦) بوابة التحقق (idverify) بتطلب التلاتة للشركة — نفس نتيجة تصنيف التسجيل
  const IV = require('../idverify');
  const ivs = IV.status('client', s && s.client_class, IV.docsFromSignup(s && s.id));
  ok(ivs.required.includes('السجل التجاري') && ivs.required.includes('البطاقة الضريبية') && ivs.required.includes('بطاقة الرقم القومي'), '٦) idverify للشركة = سجل + ضريبي + تحقيق شخصية', { required: ivs.required });

  // ٧) الفرد ما اتغيرش: لسه «فرد» (حماية من إني أقلب التصنيف للكل)
  const r2 = await H.call('POST', '/api/signup', {
    body: { kind: 'client', client_class: 'فرد', name: 'عميل فرد تجربة', phone: '01055500002', email: 'ind1@ex.com', password: 'pass123456', national_id: '29001011234567', accept_terms: true },
  });
  ok(r2.status === 200, '٧) تسجيل عميل فرد بيرجع ٢٠٠', { s: r2.status, j: r2.json });
  const u2 = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01055500002');
  const s2 = u2 ? H.db.prepare('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u2.id) : null;
  ok(s2 && s2.client_class === 'فرد', '٧) signups.client_class للفرد = «فرد»', s2 && { client_class: s2.client_class });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
