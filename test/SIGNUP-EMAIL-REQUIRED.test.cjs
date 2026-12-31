// قرار محمد ٣١ ديسمبر ٢٠٢٦: الإيميل **إجباري** في التسجيل (كان اختياري بقرار ٢٦ ديسمبر).
// الفحص: التسجيل من غير إيميل مرفوض برسالة واضحة، وبإيميل بينشئ حساب بإيميل محفوظ وغير موثّق،
// والإيميل المكرر مرفوض. ومسار «إضافة الإيميل بعد كده» لسه شغال (مالوش علاقة بالبوابة دي).
const H = require('./_evharness').boot('signupemailreq');
const assert = require('assert');

const base = { kind: 'client', name: 'محمد التجربة', phone: '01000000999', password: 'Str0ng!pass2026', accept_terms: true, client_class: 'فرد', national_id: '29001010100011' };

(async () => {
  // ١) من غير إيميل ⇒ ٤٠٠ ورسالة واضحة
  let r = await H.call('POST', '/api/signup', { body: Object.assign({}, base) });
  assert.strictEqual(r.status, 400, 'تسجيل بلا إيميل ⇒ ٤٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 140));
  assert.ok(/الإيميل مطلوب/.test(String(r.body)), 'الرسالة بتقول الإيميل مطلوب — ' + String(r.body).slice(0, 140));

  // ٢) إيميل غلط ⇒ ٤٠٠
  r = await H.call('POST', '/api/signup', { body: Object.assign({}, base, { email: 'not-an-email' }) });
  assert.strictEqual(r.status, 400, 'إيميل غلط ⇒ ٤٠٠ — الفعلي ' + r.status);

  // ٣) بإيميل صحيح ⇒ الحساب بيتعمل والإيميل محفوظ وغير موثّق
  r = await H.call('POST', '/api/signup', { body: Object.assign({}, base, { email: 'newguy@example.test' }) });
  assert.ok(r.status < 400, 'تسجيل بإيميل ⇒ نجاح — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 160));
  const u = H.db.prepare("SELECT email, email_verified, role FROM users WHERE lower(email)='newguy@example.test'").get();
  assert.ok(u, 'المستخدم اتعمل بالإيميل');
  assert.strictEqual(String(u.email), 'newguy@example.test', 'الإيميل محفوظ على المستخدم');
  assert.strictEqual(Number(u.email_verified), 0, 'الإيميل لسه محتاج تحقق (الكود بيتبعت عليه)');

  // ٤) نفس الإيميل تاني ⇒ ٤٠٠ (مفيش حسابين بإيميل واحد)
  const before = H.db.prepare('SELECT COUNT(*) c FROM users').get().c;
  r = await H.call('POST', '/api/signup', { body: Object.assign({}, base, { phone: '01000000998', email: 'newguy@example.test' }) });
  assert.strictEqual(r.status, 400, 'إيميل مكرر ⇒ ٤٠٠ — الفعلي ' + r.status);
  assert.strictEqual(H.db.prepare('SELECT COUNT(*) c FROM users').get().c, before, 'مفيش حساب جديد اتعمل');

  console.log('SIGNUP-EMAIL-REQUIRED PASS ' + JSON.stringify({ no_email: 400, bad_email: 400, saved: true, verified: 0, duplicate: 400 }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
