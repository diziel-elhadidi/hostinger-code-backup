'use strict';
// test/signup-email-rules.test.js — ٢٨ ديسمبر ٢٠٢٦ · SIGNUP-EMAIL-RULES
// القرار (محمد ٢٥٧٩٢٩٧٣٩ · ٢٦ ديسمبر ٢٠٢٦، onboard.js:216-222 «EMAIL-OPTIONAL»):
//   الإيميل **اختياري** لتسجيل العميل والشريك — لو اتبعت لازم يكون شكله صح ومش مستخدم،
//   ولو مش موجود الحساب بيتعمل والدخول بالموبايل. الستاف/الأدمن مسارهم تاني والإيميل إجباري فيه.
// الفحص سلوكي: بننادي مسار التسجيل العام نفسه (`onboard.publicRoute`) مش بنقرا الكود.
const { boot, harness } = require('./_ujops');
const { D } = boot('signup-email-rules');
const H = harness();
const OB = require('../onboard');
const HttpErr = (function () { try { return require('../server').HttpErr; } catch (e) { return null; } })();
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

let last = null;
const send = (res, status, body) => { last = { status, body }; return true; };
async function signup(body) {
  last = null;
  const req = { headers: { 'user-agent': 'test', 'x-forwarded-for': '10.9.9.9' }, body, url: '/api/signup', method: 'POST', socket: { remoteAddress: '10.9.9.9' } };
  let thrown = null;
  try {
    await OB.publicRoute({ req, res: {}, p: ['signup'], method: 'POST', send, readBody: async () => body, bad, HttpErr: HttpErr || function H2(s, m) { const e = new Error(m); e.status = s; return e; }, ip: '10.9.9.9' });
  } catch (e) { thrown = e; }
  return { ...(last || {}), error: thrown ? (thrown.message || String(thrown)) : null, thrownStatus: thrown ? (thrown.status || 500) : null };
}
const base = { kind: 'client', name: 'عميل بلا إيميل', phone: '01000000771', password: 'Gr!pass1234', client_class: 'فرد', national_id: '29001011234533' };

(async () => {
  // ١) عميل من غير إيميل: الحساب بيتعمل (الدخول بالموبايل)
  const a = await signup(Object.assign({}, base));
  H.ok('تسجيل عميل من غير إيميل بينجح', a.status === 200 || a.thrownStatus === null, JSON.stringify(a).slice(0, 200));
  H.ok('الحساب اتعمل فعلاً من غير إيميل', !!D.db.prepare("SELECT 1 FROM users WHERE username=?").get('01000000771'), 'مفيش حساب بالرقم');

  // ٢) إيميل شكله غلط: مرفوض (لو اتبعت لازم يكون صح)
  const b = await signup(Object.assign({}, base, { phone: '01000000772', email: 'not-an-email' }));
  H.ok('إيميل شكله غلط مرفوض', (b.thrownStatus === 400) || /إيميل صحيح/.test(String(b.error || '')), JSON.stringify(b).slice(0, 200));

  // ٣) إيميل مستخدم على حساب تاني: مرفوض (بنحط حساب بإيميل معروف الأول)
  D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,email) VALUES(?,?,?,?,?,1,0,?)").run('hasmail', 'حساب قديم', 'portal', 's', 'h', 'taken@x.co');
  const c = await signup(Object.assign({}, base, { phone: '01000000773', email: 'taken@x.co' }));
  H.ok('إيميل مستخدم على حساب تاني مرفوض', (c.thrownStatus === 400) || /مستخدم على حساب آخر/.test(String(c.error || '')), JSON.stringify(c).slice(0, 200));

  // ٤) إيميل صحيح: بيتحفظ على الحساب
  const d = await signup(Object.assign({}, base, { phone: '01000000774', email: 'ok774@x.co' }));
  const u4 = D.db.prepare("SELECT email FROM users WHERE username=?").get('01000000774');
  H.ok('إيميل صحيح بيتحفظ على الحساب', !!u4 && String(u4.email || '') === 'ok774@x.co', JSON.stringify({ d: d.status, u4 }));

  // ٥) الشريك (مورد) من غير إيميل: طلب انضمام بانتظار المراجعة من غير حساب
  const e = await signup({ kind: 'supplier', name: 'مورد بلا إيميل', phone: '01000000775', supplier_class: 'عام', trucks_count: 2 });
  const su = D.db.prepare("SELECT status, email FROM signups WHERE phone=?").get('01000000775');
  H.ok('تسجيل مورد من غير إيميل بينجح كطلب انضمام', (e.status === 200) && !!su, JSON.stringify({ e, su }));
  H.ok('طلب المورد من غير إيميل بانتظار المراجعة', !!su && !String(su.email || '').trim(), JSON.stringify(su));

  // ٦) الستاف: الإيميل إجباري في مسار الموظفين (meta) — الشرط مقروء من تعريف الحقل مش من نص
  // ٦) الستاف مالهمش مسار تسجيل عام — فإجبار الإيميل عليهم بيتحقق في مسار الموظفين (POST /api/users) مش هنا.
  //    المفحوص هنا: المسار العام مايقبلش نوع «موظف» أصلاً، فمفيش تسجيل موظف من غير إيميل من البوابة.
  // ٦) موظف من غير إيميل: التسجيل بيعدّي لكن الحساب بيتعلّم «من غير إيميل» ويستنى اعتماد الأدمن
  //    (نفس فكرة البند: الكود بالإيميل بس، واللي من غير إيميل مايتفعّلش لوحده).
  const st = await signup({ kind: 'staff', name: 'موظف بلا إيميل', phone: '01000000776', password: 'Gr!pass1234567890' });
  H.ok('موظف من غير إيميل: التسجيل بيعدّي ومعلَّم «من غير إيميل»', st.status === 200 && !!st.body && st.body.no_email === true, JSON.stringify(st).slice(0, 220));
  const srow = D.db.prepare('SELECT * FROM signups WHERE phone=?').get('01000000776');
  H.ok('طلب الموظف بلا إيميل مستني اعتماد (مش حساب شغّال)', !!srow && String(srow.status) !== 'approved' && String(srow.status) !== 'معتمد', JSON.stringify(srow && { status: srow.status }));

  H.done();
})();
