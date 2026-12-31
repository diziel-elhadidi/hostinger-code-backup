'use strict';
// PARTY-CLIENT-CLASS (٢٥ ديسمبر ٢٠٢٦): نوع العميل (فرد/شركة) كان بيتحفظ على signups بس،
// وreqquote بيسأل parties.client_class ⇒ عميل «فرد» كان بيتطلب منه سجل تجاري وبطاقة ضريبية،
// والطلب بيترفض بـ«نوع الحساب مش مسجل». وكان مفيش أي مسار (لا فورم ولا API) بيكتب العمود ده على الطرف.
// الإصلاح: الحقل بقى في schema الطرف + التسجيل والاعتماد بيكتبوه.
const H = require('./_evharness').boot('clientclass');
const OB = require('../onboard');

const HttpErr = class extends Error { constructor(status, message) { super(message); this.status = status; } };
const signup = async (body, ip) => {
  let out = null, code = 200;
  const ctx = {
    req: { url: '/api/signup', headers: {}, socket: { remoteAddress: ip || '10.0.0.9' } },
    res: {}, url: new URL('http://x/api/signup'), p: ['signup'], method: 'POST',
    send: (r, c, b) => { out = b; code = c; },
    readBody: async () => body,
    bad: (msg) => Object.assign(new Error(msg), { status: 400 }),
    forbid: (msg) => Object.assign(new Error(msg), { status: 403 }),
    nf: (msg) => Object.assign(new Error(msg || 'nf'), { status: 404 }),
    ip: ip || '10.0.0.9', newSession: () => null, staffGoogle: null, HttpErr,
  };
  try { await OB.publicRoute(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
};

(async () => {
  const admin = { id: 1, username: 'qa-adm', name: 'QA Admin', role: 'admin' };
  const bad = (m) => { const e = new Error(m); e.isBad = true; throw e; };

  // ١) عميل «فرد» من مسار التسجيل الحقيقي
  const r1 = await signup({ kind: 'client', name: 'عميل فرد للاختبار', phone: '01098765432', password: 'StrongPass!23456', email: 'qa-cc-ind@example.com', client_class: 'فرد', national_id: '29001011234518' });
  H.ok('PARTY-CLIENT-CLASS · تسجيل العميل «فرد» عدّى', r1.code === 200 || r1.code === 201, r1.code + ' ' + JSON.stringify(r1.out).slice(0, 160));
  const u1 = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01098765432');
  const p1 = u1 && u1.party ? H.db.prepare('SELECT * FROM parties WHERE code=?').get(u1.party) : null;
  H.ok('PARTY-CLIENT-CLASS · الطرف المبدئي اتصنّف «فرد» من مسار التسجيل (مش كتابة مباشرة)', p1 && p1.client_class === 'فرد', p1 && JSON.stringify({ client_class: p1.client_class, tax_class: p1.tax_class }));

  // ٢) الاعتماد مايضيّعش التصنيف
  const s1 = H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u1.id);
  let e1 = null; try { OB.convert(s1, { type: 'عميل مباشر' }, admin, bad); } catch (e) { e1 = e; }
  H.ok('PARTY-CLIENT-CLASS · الاعتماد عدّى', !e1, e1 && e1.message);
  const p1b = H.db.prepare('SELECT * FROM parties WHERE code=?').get(u1.party);
  H.ok('PARTY-CLIENT-CLASS · بعد الاعتماد لسه «فرد»', p1b && p1b.client_class === 'فرد', p1b && p1b.client_class);
  const RQ = require('../reqquote');
  const cc = RQ.clientClass(u1.party);
  H.ok('PARTY-CLIENT-CLASS · reqquote بقى شايف العميل «فرد»', cc && cc.kind === 'person', JSON.stringify(cc));
  const IV = require('../idverify');
  H.ok('PARTY-CLIENT-CLASS · متطلبات المستندات «بطاقة الرقم القومي» بس', JSON.stringify(IV.requirements('client', p1b && p1b.client_class)) === JSON.stringify(['بطاقة الرقم القومي']), JSON.stringify(IV.requirements('client', p1b && p1b.client_class)));

  // ٣) عميل «شركة»
  const r2 = await signup({ kind: 'client', name: 'شركة للاختبار', phone: '01098765433', password: 'StrongPass!23456', email: 'qa-cc-co@example.com', client_class: 'شركة' }, '10.0.0.10');
  H.ok('PARTY-CLIENT-CLASS · تسجيل العميل «شركة» عدّى', r2.code === 200 || r2.code === 201, r2.code + ' ' + JSON.stringify(r2.out).slice(0, 160));
  const u2 = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01098765433');
  const p2 = u2 && u2.party ? H.db.prepare('SELECT * FROM parties WHERE code=?').get(u2.party) : null;
  H.ok('PARTY-CLIENT-CLASS · الطرف المبدئي «شركة»', p2 && p2.client_class === 'شركة', p2 && p2.client_class);
  H.ok('PARTY-CLIENT-CLASS · reqquote بيصنّفها company', (RQ.clientClass(u2.party) || {}).kind === 'company', JSON.stringify(RQ.clientClass(u2.party)));

  // ٤) من غير الحقل خالص ⇒ ٤٠٠ ومفيش طرف يتعمل (قرار محمد ١٢:٣٨ص — مفيش افتراضي «شركة»)
  const before = H.db.prepare('SELECT COUNT(*) c FROM parties').get().c;
  const r0 = await signup({ kind: 'client', name: 'عميل بدون تصنيف', phone: '01098765430', password: 'StrongPass!23456', email: 'qa-cc-none@example.com' }, '10.0.0.12');
  H.ok('PARTY-CLIENT-CLASS · التسجيل من غير نوع العميل بيترفض ٤٠٠', r0.code === 400, r0.code + ' ' + JSON.stringify(r0.out).slice(0, 160));
  H.ok('PARTY-CLIENT-CLASS · رسالة الرفض بتطلب فرد أو شركة', /فرد أو شركة/.test(String((r0.out && r0.out.error) || '')), String((r0.out && r0.out.error) || '').slice(0, 160));
  const after = H.db.prepare('SELECT COUNT(*) c FROM parties').get().c;
  H.ok('PARTY-CLIENT-CLASS · مفيش طرف اتعمل من المحاولة دي', after === before, before + ' → ' + after);

  // ٥) تصنيف غير صالح ⇒ ٤٠٠ مش حفظ صامت
  const r3 = await signup({ kind: 'client', name: 'عميل تصنيف غلط', phone: '01098765434', password: 'StrongPass!23456', email: 'qa-cc-bad@example.com', client_class: 'مؤسسة' }, '10.0.0.11');
  H.ok('PARTY-CLIENT-CLASS · تصنيف غير صالح بيترفض ٤٠٠', r3.code === 400, r3.code + ' ' + JSON.stringify(r3.out).slice(0, 160));

  // ٥) المسار الإداري: تعديل التصنيف من فورم الطرف (prepare) — العمود بقى حقل في schema الطرف
  const SRV = require('../server');
  const p2row = H.db.prepare('SELECT * FROM parties WHERE code=?').get(u2.party);
  const pr = SRV.prepare('parties', { client_class: 'فرد', national_id: '29001011234519' }, admin, p2row);
  H.db.prepare('UPDATE parties SET client_class=? WHERE code=?').run(pr.out.client_class, u2.party);
  const p2c = H.db.prepare('SELECT client_class FROM parties WHERE code=?').get(u2.party);
  H.ok('PARTY-CLIENT-CLASS · الإداري بيغيّر التصنيف من مسار prepare', p2c && p2c.client_class === 'فرد', JSON.stringify(p2c));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
