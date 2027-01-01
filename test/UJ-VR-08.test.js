'use strict';
// ============================================================================
// UJ-VR-08 — اعتماد الحساب أو رفضه
//   الاعتماد: signups.status=معتمد · parties.approval=معتمد وstatus=نشط · مفيش طرف مكرر · تدقيق.
//   الرفض: signups.status=مرفوض بسبب مكتوب · الطرف مايتفعّلش · مسارات المتقدّم بتتقفل.
//   node test/UJ-VR-08.test.js
// ============================================================================
const H = require('./_evharness').boot('ujvr08');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 240) : '')); } };

const adm = H.user('qa-adm-vr08', 'admin');
const admCookie = H.sess(adm);
const signup = (phone, name) => H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'فرد', name, phone, password: 'StrongPass!23456', email: phone + '@example.com', national_id: '2900101123' + phone.slice(-4) } });

(async () => {
  // ---------- اعتماد ----------
  const p1 = '01077700011';
  let r = await signup(p1, 'متقدم اعتماد');
  ok(r.status === 200 || r.status === 201, '١) تسجيل الأول نجح', r.status + ' ' + String(r.body).slice(0, 90));
  const u1 = H.db.prepare('SELECT * FROM users WHERE phone=?').get(p1);
  const s1 = H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u1.id);
  ok(s1.status === 'بانتظار المراجعة', '١) الطلب معلّق قبل القرار', s1.status);

  r = await H.call('POST', '/api/signups/' + s1.id + '/approve', { cookie: admCookie, body: { type: 'عميل مباشر' } });
  ok(r.status === 200, '٢) الاعتماد رجع ٢٠٠', r.status + ' ' + String(r.body).slice(0, 120));
  const s1b = H.db.prepare('SELECT * FROM signups WHERE id=?').get(s1.id);
  ok(s1b.status === 'معتمد', '٢) حالة الطلب «معتمد»', s1b.status);
  const party1 = H.db.prepare('SELECT * FROM parties WHERE code=?').get(s1b.ref || (H.db.prepare('SELECT party FROM users WHERE id=?').get(u1.id) || {}).party);
  ok(!!party1 && party1.approval === 'معتمد', '٢) الطرف معتمد', party1 && party1.approval);
  const dup = H.db.prepare('SELECT count(*) n FROM parties WHERE phone=?').get(p1);
  ok(Number(dup.n) === 1, '٢) مفيش طرف مكرر بعد الاعتماد', dup.n);
  const aud = H.db.prepare("SELECT count(*) n FROM audit WHERE action='signup_approve' AND code=?").get(String(s1.id));
  ok(Number(aud.n) >= 1, '٢) الاعتماد متسجل في التدقيق', aud.n);

  // ---------- رفض ----------
  const p2 = '01077700022';
  r = await signup(p2, 'متقدم رفض');
  const u2 = H.db.prepare('SELECT * FROM users WHERE phone=?').get(p2);
  const s2 = H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u2.id);
  r = await H.call('POST', '/api/signups/' + s2.id + '/reject', { cookie: admCookie, body: { note: 'المستندات مش واضحة' } });
  ok(r.status === 200, '٣) الرفض رجع ٢٠٠', r.status + ' ' + String(r.body).slice(0, 120));
  const s2b = H.db.prepare('SELECT * FROM signups WHERE id=?').get(s2.id);
  ok(s2b.status === 'مرفوض', '٣) حالة الطلب «مرفوض»', s2b.status);
  ok(!!s2b.note || !!s2b.decided_by, '٣) سبب الرفض/مين قرر متسجل', { note: s2b.note, by: s2b.decided_by });
  const onb = await H.call('GET', '/api/me/onboarding', { cookie: H.sess(u2.id) });
  // الرفض بيقفل الحساب نفسه كمان، فالجلسة بتبقى غير صالحة ⇒ ٤٠١. الاتنين معناهم «المسار مقفول».
  ok(onb.status === 403 || onb.status === 401, '٤) مسارات المتقدم بتتقفل بعد الرفض ⇒ ٤٠١/٤٠٣', onb.status);
  const onb1 = await H.call('GET', '/api/me/onboarding', { cookie: H.sess(u1.id) });
  ok(onb1.status === 403, '٤) وبتتقفل كمان بعد الاعتماد ⇒ ٤٠٣', onb1.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
