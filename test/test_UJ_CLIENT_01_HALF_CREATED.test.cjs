'use strict';
// test_UJ_CLIENT_01_HALF_CREATED — التسجيل ما يخلّيش حساب نصف-متكوّن وطريق مسدود.
// قبل الإصلاح: الحساب والطرف بيتعملوا، بعدين إرسال الكود يفشل ⇒ ٥٠٣ «تعذر إرسال كود التحقق»،
// وإعادة المحاولة بنفس الرقم ⇒ ٤٠٠ «هذا الرقم له حساب بالفعل» ⇒ المستخدم واقف: حساب موجود ومفيش مكمّل.
const H = require('./_evharness').boot('ujc01h');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };
(async () => {
  const body = { kind: 'client', client_class: 'فرد', name: 'عميل نصف مكتمل', phone: '01011119999', email: 'half@ex.com', password: 'pass123456', national_id: '29001011234567', accept_terms: true };
  const a = await H.call('POST', '/api/signup', { body });
  ok(a.status === 200, 'التسجيل بيرجّع ٢٠٠ حتى لو كود التحقق ما اتبعتش (مش ٥٠٣)', { s: a.status, j: JSON.stringify(a.json) });
  ok(a.json && a.json.ok === true && a.json.need_email_otp === true, 'الرد بيقول إن الحساب اتعمل ومحتاج تأكيد بريد', JSON.stringify(a.json));
  ok(a.json && a.json.code_sent === false, 'الرد بيقول صريح إن الكود ما اتبعتش', a.json && a.json.code_sent);
  ok(a.json && /أرسل كود التحقق/.test(String(a.json.message || '')), 'الرسالة بتقول للمستخدم يعمل إيه', a.json && a.json.message);

  const u = H.db.prepare('SELECT id,role,party,email FROM users WHERE phone=?').get('01011119999');
  ok(!!u && !!u.party, 'الحساب والطرف موجودين (مفيش حذف)', u && { party: u.party, role: u.role });

  // إعادة المحاولة: مفيش طريق مسدود — الرسالة بتقول يكمّل التحقق
  const b = await H.call('POST', '/api/signup', { body });
  const msg = String((b.json || {}).error || '');
  ok(b.status === 400 && /محتاج تأكيد البريد/.test(msg) && /أرسل كود التحقق/.test(msg), 'إعادة المحاولة بتقول يكمّل التحقق مش «له حساب بالفعل»', { s: b.status, e: msg });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
