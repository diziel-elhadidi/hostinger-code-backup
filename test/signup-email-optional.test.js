'use strict';
// EMAIL-OPTIONAL (قرار محمد ٢٥٧٩٢٩٧٣٩ · ٢٦ ديسمبر ٢٠٢٦): الإيميل اختياري للعميل والشريك في /api/signup.
// لو اتبعت لازم شكله صح؛ لو مش موجود الحساب بيتعمل من غير كود بريد. الستاف لسه إيميله إجباري.
const H = require('./_evharness').boot('emailopt');
const OB = require('../onboard');
const HttpErr = class extends Error { constructor(s, m) { super(m); this.status = s; } };

const signup = async (body, ip) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/signup', headers: {}, socket: { remoteAddress: ip || '10.2.0.9' } }, res: {}, url: new URL('http://x/api/signup'),
    p: ['signup'], method: 'POST', send: (r, c, b) => { out = b; code = c; }, readBody: async () => body,
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }), ip: ip || '10.2.0.9', newSession: () => null, staffGoogle: null, HttpErr };
  try { await OB.publicRoute(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
};

(async () => {
  // ١) عميل من غير إيميل ⇒ ٢٠٠ والحساب اتعمل، ومفيش كود بريد
  const r1 = await signup({ kind: 'client', name: 'عميل بدون إيميل', phone: '01022220001', password: 'Abcd1234Efgh5678', client_class: 'فرد', national_id: '29001011234530' });
  H.ok('EMAIL-OPTIONAL · تسجيل من غير إيميل ⇒ ٢٠٠', r1.code === 200, r1.code + ' ' + JSON.stringify(r1.out).slice(0, 160));
  H.ok('EMAIL-OPTIONAL · الرد بيقول مفيش إيميل (مفيش كود بريد)', !!(r1.out && r1.out.no_email === true) && !r1.out.need_email_otp, JSON.stringify(r1.out).slice(0, 160));
  const u1 = H.db.prepare('SELECT id, email, role FROM users WHERE phone=?').get('01022220001');
  H.ok('EMAIL-OPTIONAL · الحساب اتعمل بإيميل فاضي', !!u1 && !String(u1.email || '').trim(), JSON.stringify(u1 || null));

  // ٢) عميل بإيميل غلط ⇒ ٤٠٠
  const r2 = await signup({ kind: 'client', name: 'عميل إيميل غلط', phone: '01022220002', password: 'Abcd1234Efgh5678', email: 'not-an-email', client_class: 'فرد', national_id: '29001011234531' }, '10.2.0.10');
  H.ok('EMAIL-OPTIONAL · إيميل غير صالح ⇒ ٤٠٠', r2.code === 400 && /إيميل صحيح/.test(String((r2.out || {}).error)), r2.code + ' ' + String((r2.out || {}).error).slice(0, 140));

  // ٣) عميل بإيميل صح ⇒ كود بريد زي الأول
  const r3 = await signup({ kind: 'client', name: 'عميل بإيميل', phone: '01022220003', password: 'Abcd1234Efgh5678', email: 'ok@example.com', client_class: 'فرد', national_id: '29001011234532' }, '10.2.0.11');
  H.ok('EMAIL-OPTIONAL · إيميل صحيح ⇒ مسار كود البريد زي الأول', r3.code === 200 || r3.code === 503, r3.code + ' ' + JSON.stringify(r3.out).slice(0, 140));

  // ٤) الستاف: الإيميل لسه إجباري
  const adm = H.user('qa-em-adm', 'admin'); const ck = H.sess(adm);
  const r4 = await H.call('POST', '/api/users', { cookie: ck, body: { username: 'qa-staff-noemail', name: 'ستاف بدون إيميل', role: 'operations', password: 'Abcd1234Efgh5678', phone: '01022220009', account_password: 'pw-qa-em-adm' } });
  H.ok('EMAIL-OPTIONAL · الستاف بدون إيميل ⇒ ٤٠٠ (لسه إجباري)', r4.status === 400 && /الإيميل إجباري/.test(String(r4.body)), r4.status + ' ' + String(r4.body).slice(0, 140));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
