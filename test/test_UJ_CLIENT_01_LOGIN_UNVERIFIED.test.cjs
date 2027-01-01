'use strict';
// test_UJ_CLIENT_01_LOGIN_UNVERIFIED — قرار محمد (١ يناير ٢٠٢٧): مفيش جلسة قبل تأكيد الإيميل.
// العيب: POST /api/login بكلمة السر كان بيدّي جلسة كاملة (refresh_token) لحساب email_verified=0،
//   رغم إن رد التسجيل نفسه بيقول «لا جلسة قبل تأكيد الكود» — يعني بوابة تأكيد البريد بتتخطى.
const H = require('./_evharness').boot('ujc01lv');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  // عميل سجّل ولسه ما أكّدش الإيميل
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'فرد', name: 'عميل مش متحقق', phone: '01055500020', email: 'unv@ex.com', password: 'pass123456', national_id: '29001011234567', accept_terms: true } });
  ok(r.status === 200, '٠) التسجيل عدّى', { s: r.status, j: r.json });
  const u = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01055500020');
  ok(u && Number(u.email_verified) === 0, '٠) الحساب لسه غير متحقق', u && { ev: u.email_verified });

  // ١) الدخول بكلمة السر: مفيش جلسة
  const lg = await H.call('POST', '/api/login', { body: { username: '01055500020', password: 'pass123456' } });
  ok(lg.status === 403, '١) الدخول بكلمة السر قبل تأكيد الإيميل مرفوض ٤٠٣', { s: lg.status, j: lg.json });
  const setCk = String((lg.headers && (lg.headers['Set-Cookie'] || lg.headers['set-cookie'])) || '');
  ok(!/sid=|csid=/.test(setCk) && !(lg.json && lg.json.refresh_token), '١) الرد مافيهوش كوكي جلسة ولا refresh_token', { ck: setCk.slice(0, 80), rt: !!(lg.json && lg.json.refresh_token) });
  ok(lg.json && lg.json.need_email_otp === true, '١) الرد بيقول إن المطلوب كود إيميل', lg.json);
  ok(lg.json && /تأكيد|تحقق/.test(String(lg.json.error || '')), '١) رسالة واضحة عن تأكيد البريد', lg.json && { error: lg.json.error });

  // ٢) إعادة إرسال الكود متاحة من غير جلسة
  const resend = await H.call('POST', '/api/auth/otp/send', { body: { email: 'unv@ex.com' } });
  ok(resend.status === 200, '٢) إعادة إرسال الكود شغالة من غير جلسة', { s: resend.status, j: resend.json });

  // ٣) كود غلط لسه بيترفض
  const bad = await H.call('POST', '/api/auth/otp/verify', { body: { email: 'unv@ex.com', code: '000000' } });
  ok(bad.status === 401, '٣) كود غلط بيترفض ٤٠١', { s: bad.status });

  // ٤) بعد التحقق الحساب بيدخل عادي
  H.db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(u.id);
  const lg2 = await H.call('POST', '/api/login', { body: { username: '01055500020', password: 'pass123456' } });
  ok(lg2.status === 200, '٤) الحساب المؤكَّد بيدخل ٢٠٠', { s: lg2.status, j: lg2.json });

  // ٥) الموظف ما اتقفلش بالقاعدة الجديدة (دوره مش عميل بوابة)
  H.ins('users', { username: 'staff1', name: 'موظف', role: 'operations', active: 1, email: 'st1@ex.com', email_verified: 0, salt: 'x', hash: 'y' });
  const lg3 = await H.call('POST', '/api/login', { body: { username: 'staff1', password: 'wrong' } });
  ok(!(lg3.status === 403 && /تأكيد بريدك|تأكيد الإيميل/.test(String((lg3.json || {}).error || ''))), '٥) الموظف مش متأثر بقاعدة العميل', { s: lg3.status, j: lg3.json });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
