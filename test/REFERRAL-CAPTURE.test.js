'use strict';
// REFERRAL-CAPTURE — كود الإحالة لازم يتسجل فعلًا على المستخدم الجديد (users.referrer_user) وفي referral_log.
// كان المسار بيقرا ref_code/code بس، ولينك المشاركة بيوصل ?ref=CODE ⇒ التسجيلات من اللينكات كانت من غير مُحيل.
const DIR = require('./_drill').mk('refcap-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('refcap');
const RF = require('../referral');
const OB = require('../onboard');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

const signup = async (body, query) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/signup' + (query || ''), headers: { 'x-requested-with': 'app' }, socket: {} }, res: {}, p: ['signup'], method: 'POST',
    send: (r, c, b) => { out = b; code = c; }, readBody: async () => body,
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'مش موجود'), { status: 404 }),
    HttpErr: class extends Error { constructor(s, m) { super(m); this.status = s; } } };
  try { await OB.publicRoute(ctx); } catch (e) { if (!out) { out = { error: e.message }; code = e.status || 500; } }
  return { code, out };
};
const userOf = (phone) => H.D.db.prepare('SELECT id, referrer_user, ref_code, my_code FROM users WHERE username=?').get(phone);

(async () => {
  try {
    // مُحيل موجود بكود خاص
    const refUser = H.user('referrer1', 'client', { party: null });
    const myCode = RF.myCode(refUser);
    ok(!!myCode, '١) المُحيل عنده كود إحالة', myCode);

    // ١) تسجيل بكود صحيح في الجسم (ref_code)
    let r = await signup({ kind: 'client', client_class: 'شركة', name: 'مُحال ١', phone: '01000000701', password: 'a'.repeat(20), email: 'r1@example.test', ref_code: myCode, accept_terms: true });
    const u1 = userOf('01000000701');
    ok(!!u1, '٢) التسجيل اتعمل', JSON.stringify(r.out).slice(0, 120));
    ok(u1 && +u1.referrer_user === +refUser, '٣) referrer_user اتكتب على المستخدم', u1 && u1.referrer_user);
    const log1 = H.D.db.prepare("SELECT count(*) c FROM referral_log WHERE user_id=? AND action='attach'").get(u1 ? u1.id : -1);
    ok(log1.c >= 1, '٤) واتسجل في referral_log', log1.c);

    // ٢) تسجيل من لينك مشاركة ?ref=CODE (الكويري بس)
    r = await signup({ kind: 'client', client_class: 'شركة', name: 'مُحال ٢', phone: '01000000702', password: 'a'.repeat(20), email: 'r2@example.test', accept_terms: true }, '?ref=' + encodeURIComponent(myCode));
    const u2 = userOf('01000000702');
    ok(!!u2 && +u2.referrer_user === +refUser, '٥) ?ref=CODE بيسجّل المُحيل كمان', u2 && u2.referrer_user);

    // ٣) كود وهمي ⇒ مفيش مُحيل (تجاهل معلن، الحساب بيكمل)
    r = await signup({ kind: 'client', client_class: 'شركة', name: 'مُحال ٣', phone: '01000000703', password: 'a'.repeat(20), email: 'r3@example.test', ref_code: 'ZZZZ9999', accept_terms: true });
    const u3 = userOf('01000000703');
    // السلوك المعلن: كود وهمي إما يترفض التسجيل (٤٠٠) أو يتجاهل والمستخدم يتسجل من غير مُحيل — الاتنين مقبولين،
    // اللي ممنوع إن يتسجل مُحيل وهمي.
    const rejected = r.code === 400;
    const ignored = !!u3 && u3.referrer_user == null;
    ok(rejected || ignored, '٦) كود وهمي ⇒ رفض ٤٠٠ أو تجاهل (مفيش مُحيل وهمي)', JSON.stringify({ code: r.code, u3: u3 && u3.referrer_user }));

    // ٤) من غير كود ⇒ null
    r = await signup({ kind: 'client', client_class: 'شركة', name: 'بدون كود', phone: '01000000704', password: 'a'.repeat(20), email: 'r4@example.test', accept_terms: true });
    const u4 = userOf('01000000704');
    ok(!!u4 && u4.referrer_user == null, '٧) من غير كود ⇒ referrer_user فاضي', u4 && u4.referrer_user);

    // ٥) مفيش إحالة لنفسه
    ok(!(u1 && u1.referrer_user && +u1.referrer_user === +u1.id), '٨) مفيش حساب مُحيل لنفسه', u1 && u1.referrer_user);
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
