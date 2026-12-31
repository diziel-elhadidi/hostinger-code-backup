'use strict';
// ============================================================================
// test/signup-email-rules-approval-1229.test.js — قرار محمد ٢٩ ديسمبر ٢٠٢٦ (٥:٢١م)
//   (١) الإيميل **اختياري** لتسجيل العميل/الشريك، ولو اتبعت: صيغته صح ومش مكرر.
//   (٢) اللي بيسجل بإيميل بيدخل بكود على الإيميل (مسار الكود).
//   (٣) اللي من غير إيميل حسابه **يستنى اعتماد الشركة قبل أول طلب**.
//   (٤) الموظفين: الإيميل إجباري (مسار POST /api/users).
//   الحارس: onboard.needsApprovalBeforeOrder — والبوابة في portal.js على إنشاء الطلب.
//   node test/SIGNUP-EMAIL-RULES.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// الكود بيتكتب في ملف السجل على التيست (emailauth.deliver) — من غيره الإرسال «فاشل» والرد ٥٠٣
const ECHO = path.join(os.tmpdir(), 'dz-signup-email-rules-' + process.pid + '.log');
try { fs.writeFileSync(ECHO, ''); } catch (e) { }
process.env.DIZIEL_OTP_ECHO_FILE = ECHO;

const N = require('./_named')('SIGNUP-EMAIL-RULES-APPROVAL');
const H = require('./_evharness').boot('signupemailrules');

const PW = 'Test1234';
const signup = (body, ip) => H.call('POST', '/api/signup', { body: Object.assign({ kind: 'client', name: 'عميل إيميل', password: PW, client_class: 'شركة', accept_terms: true }, body), ip });
const login = (phone, pw) => H.call('POST', '/api/login', { body: { username: phone, password: pw, remember: 1 } });
const ck = (r) => { const h = (r && r.headers) || {}; const v = h['set-cookie'] || h['Set-Cookie'] || []; return (Array.isArray(v) ? v : [v]).map((c) => String(c).split(';')[0]).join('; '); };
// جسم الطلب الحقيقي اللي شاشة العميل بتبعته (نفس حقول PORTAL-REQUEST-ROUTE)
const order = (cookie, to) => H.call('POST', '/api/portal/requests', {
  cookie, body: {
    from_place: 'القاهرة', to_place: to || 'الإسكندرية', tons: 20, truck_type: 'تريلا',
    from_lat: 30.04, from_lng: 31.23, to_lat: 31.18, to_lng: 29.92, cargo: 'حديد',
    ins_type: 'uninsured', cargo_value: 400000, deliver_by: '2027-01-10',
    calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'توقيع إلكتروني مجاني'
  }
});
const codeFor = (phone) => { try { const lines = fs.readFileSync(ECHO, 'utf8').split('\n').filter(Boolean); for (let i = lines.length - 1; i >= 0; i--) { const f = lines[i].split(' '); if (f[0] === phone) return f[2]; } } catch (e) { } return null; };

(async () => {
  const OB = require(path.join(N.ROOT, 'onboard'));

  // ---------- (١+٢) بإيميل: التسجيل + كود على الإيميل ----------
  const P1 = '01000000701';
  let r = await signup({ phone: P1, email: 'Client.One@Example.com' });
  N.ok(r.status === 200, '(١) تسجيل عميل بإيميل ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  N.ok((r.json || {}).need_email_otp === true, '(٢) الرد بيطلب كود على الإيميل (need_email_otp)', JSON.stringify(r.json || {}).slice(0, 140));
  const _sess = H.db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=(SELECT id FROM users WHERE phone=?)').get(P1) || {};
  N.ok(Number(_sess.n) === 0, '(٢) ومفيش جلسة دخول قبل تأكيد الكود (الكوكي بتاع الكود مش جلسة)', JSON.stringify(_sess));
  const u1 = H.db.prepare('SELECT * FROM users WHERE phone=?').get(P1) || {};
  N.ok(String(u1.email || '') === 'client.one@example.com', '(١) الإيميل اتحفظ على الحساب (بحروف صغيرة)', JSON.stringify(u1.email));
  const otpRow = H.db.prepare('SELECT COUNT(*) n FROM login_otp WHERE user_id=?').get(u1.id) || {};
  N.ok(Number(otpRow.n) === 1, '(٢) اتولد كود تحقق واحد على الإيميل', JSON.stringify(otpRow));
  const code1 = codeFor(P1);
  N.ok(/^\d{6}$/.test(String(code1 || '')), '(٢) الكود اتبعت فعلًا (٦ أرقام في سجل الإرسال)', String(code1));
  r = await H.call('POST', '/api/signup/verify', { cookie: ck(r), body: { phone: P1, code: code1 } });
  N.ok(r.status === 200 && !!ck(r), '(٢) الكود صح ⇒ ٢٠٠ + جلسة', r.status + ' ' + String(r.body).slice(0, 140));
  const v1 = H.db.prepare('SELECT email_verified, role FROM users WHERE phone=?').get(P1) || {};
  N.ok(Number(v1.email_verified) === 1, '(٢) الإيميل بقى مؤكَّد على الحساب', JSON.stringify(v1));

  // ---------- (١) صيغة غلط + مكرر ----------
  r = await signup({ phone: '01000000702', email: 'not-an-email' }, '10.9.9.11');
  N.ok(r.status === 400 && /إيميل صحيح/.test(String(r.body)), '(١) إيميل بصيغة غلط ⇒ ٤٠٠ برسالة صريحة', r.status + ' ' + String(r.body).slice(0, 160));
  r = await signup({ phone: '01000000703', email: 'CLIENT.ONE@example.com' }, '10.9.9.12');
  N.ok(r.status === 400 && /مستخدم/.test(String(r.body)), '(١) إيميل مكرر (بحروف كبيرة) ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 160));

  // ---------- (٣) من غير إيميل: يدخل، بس مفيش طلب قبل الاعتماد ----------
  const P3 = '01000000704';
  r = await signup({ phone: P3 }, '10.9.9.13');
  N.ok(r.status === 200 && (r.json || {}).no_email === true, '(٣) تسجيل من غير إيميل ⇒ ٢٠٠ + no_email', r.status + ' ' + String(r.body).slice(0, 160));
  const u3 = H.db.prepare('SELECT id, role, party, email FROM users WHERE phone=?').get(P3) || {};
  N.ok(u3.role === 'portal', '(٣) الحساب دوره «بوابة» (يقدر يدخل)', JSON.stringify(u3.role));
  const s3 = H.db.prepare('SELECT status FROM signups WHERE phone=?').get(P3) || {};
  N.ok(s3.status === 'بانتظار المراجعة', '(٣) صف التسجيل «بانتظار المراجعة» (مفيش اعتماد تلقائي)', JSON.stringify(s3));
  N.ok(OB.needsApprovalBeforeOrder(u3) === true, '(٣) الحارس بيقول: محتاج اعتماد قبل أول طلب', String(OB.needsApprovalBeforeOrder(u3)));
  try { H.db.prepare('UPDATE parties SET is_test=0').run(); } catch (e) { }   // سياق التيست: الطرف بيتكتب is_test=1 وقراءة البوابة بتستثنيه
  let li = await login(P3, PW);
  N.ok(li.status === 200, '(٣) الدخول بيمشي (الدخول مش مربوط بالاعتماد)', li.status + ' ' + String(li.body).slice(0, 140));
  const C3 = ck(li);
  r = await order(C3);
  N.ok(r.status === 400 || r.status === 403, '(٣) أول طلب قبل الاعتماد ⇒ مرفوض', r.status + ' ' + String(r.body).slice(0, 200));
  N.ok(/اعتماد الشركة/.test(String(r.body)), '(٣) والرسالة بتقول «مستني اعتماد الشركة»', String(r.body).slice(0, 220));
  const noOrders = H.db.prepare('SELECT COUNT(*) n FROM offers WHERE client=?').get(String(u3.party || '')) || {};
  N.ok(Number(noOrders.n) === 0, '(٣) ومفيش نقلة اتكتبت للطرف', JSON.stringify(noOrders));

  // ---------- (٣ب) بعد اعتماد الشركة: الطلب بيمشي ----------
  H.D.withTest(() => H.db.prepare('UPDATE signups SET status=? WHERE user_id=?').run('معتمد', u3.id));
  H.D.bump();
  const u3b = H.db.prepare('SELECT * FROM users WHERE id=?').get(u3.id) || {};
  N.ok(OB.needsApprovalBeforeOrder(u3b) === false, '(٣) بعد الاعتماد الحارس بيقفل', String(OB.needsApprovalBeforeOrder(u3b)));
  // بوابة أوراق العميل (CLIENT-DOCS-GATE) حارس تاني مستقل: بنسدّها هنا عشان الفحص يقيس بوابة الاعتماد بس
  const IV = require(path.join(N.ROOT, 'idverify'));
  for (const k of IV.requirements('client', 'شركة')) H.D.withTest(() => H.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES('parties',?,?,?,?,?,?,?,?)").run(String(u3.party || ''), k, k + '.pdf', 'application/pdf', 1024, 'test/' + encodeURIComponent(k) + '.pdf', String(Date.now()), 'test'));
  H.D.bump();
  r = await order(C3, 'أسوان');
  N.ok(r.status === 200 || r.status === 201, '(٣) بعد الاعتماد الطلب بيمشي (٢٠٠/٢٠١)', r.status + ' ' + String(r.body).slice(0, 220));

  // ---------- (٣ج) اللي عنده إيميل: مش متأثر بالحارس ----------
  const u1b = H.db.prepare('SELECT * FROM users WHERE phone=?').get(P1) || {};
  N.ok(OB.needsApprovalBeforeOrder(u1b) === false, '(٣) عميل بإيميل (لسه بانتظار المراجعة) مش محجوز على الاعتماد', String(OB.needsApprovalBeforeOrder(u1b)));
  N.ok(OB.needsApprovalBeforeOrder({ id: 1, role: 'operations', email: '' }) === false, '(٣) حساب موظف مش داخل تحت القاعدة', '');

  // ---------- (٤) الموظفين: الإيميل إجباري ----------
  const SRV = N.read('server.js');
  N.ok(/الإيميل إجباري لأي حساب جديد/.test(SRV), '(٤) إنشاء حساب موظف من غير إيميل مرفوض على السيرفر', '');
  N.ok(/if \(!mail \|\| !require\('\.\/mail'\)\.EMAIL_RE\.test\(mail\)\) throw bad\('الإيميل إجباري/.test(SRV), '(٤) والشرط نفسه جوه مسار POST /api/users', '');

  // ---------- (٥) الحارس مركزي والبوابة مركّبة على إنشاء الطلب ----------
  N.ok(typeof OB.needsApprovalBeforeOrder === 'function', '(٥) الحارس متصدّر من onboard.js', typeof OB.needsApprovalBeforeOrder);
  N.ok(/needsApprovalBeforeOrder\(u\)/.test(N.read('portal.js')), '(٥) ومسار إنشاء الطلب بينادي نفس الحارس (مفيش نسخة تانية من القاعدة)', '');

  try { fs.unlinkSync(ECHO); } catch (e) { }
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
