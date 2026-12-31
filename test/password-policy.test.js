'use strict';
// PW-POLICY (قرار محمد ٢٥٧٩٢٩٧٣٩ · ٢٦ ديسمبر ٢٠٢٦): العميل والشريك ٨ · الستاف والأدمن ١٦ — من الإعدادات مش من الكود.
// الفحص على المسارات الحقيقية: تسجيل /api/signup · إنشاء ستاف POST /api/users · تعديل حساب بكلمة مرور جديدة.
const H = require('./_evharness').boot('pwpolicy');
const HttpErr = class extends Error { constructor(s, m) { super(m); this.status = s; } };
const OB = require('../onboard');

const signup = async (body, ip) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/signup', headers: {}, socket: { remoteAddress: ip || '10.1.0.9' } }, res: {}, url: new URL('http://x/api/signup'),
    p: ['signup'], method: 'POST', send: (r, c, b) => { out = b; code = c; }, readBody: async () => body,
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }), ip: ip || '10.1.0.9', newSession: () => null, staffGoogle: null, HttpErr };
  try { await OB.publicRoute(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
};

(async () => {
  let PP = null; try { PP = require('../pwpolicy'); } catch (e) { PP = null; }   // على faf21856 الموديول مش موجود — الفحص السلوكي تحت هو الحكم
  H.ok('PW-POLICY · الافتراضي: شريك ٨ · ستاف ١٦', !!PP && PP.minFor('client') === 8 && PP.minFor('admin') === 16 && PP.minFor('driver') === 8 && PP.minFor('owner') === 8, PP ? JSON.stringify(PP.cfg()) : 'pwpolicy مش موجود');

  // ١) عميل بـ٨ يعدّي · بـ٧ يترفض
  const c8 = await signup({ kind: 'client', name: 'عميل باسورد ٨', phone: '01011110001', password: 'Abcd1234', email: 'p8@example.com', client_class: 'فرد', national_id: '29001011234520' });
  H.ok('PW-POLICY · عميل بـ٨ حروف بيعدّي', c8.code === 200, c8.code + ' ' + JSON.stringify(c8.out).slice(0, 140));
  const c7 = await signup({ kind: 'client', name: 'عميل باسورد ٧', phone: '01011110002', password: 'Abcd123', email: 'p7@example.com', client_class: 'فرد', national_id: '29001011234521' }, '10.1.0.10');
  H.ok('PW-POLICY · عميل بـ٧ حروف بيترفض ٤٠٠', c7.code === 400 && /8 حرف/.test(String(c7.out && c7.out.error)), c7.code + ' ' + String((c7.out || {}).error).slice(0, 120));

  // ٢) ستاف: إنشاء بـ٨ يترفض · بـ١٦ يعدّي
  const adm = H.user('qa-pw-adm', 'admin');
  const ck = H.sess(adm);
  const mkStaff = (pw, un) => H.call('POST', '/api/users', { cookie: ck, body: { username: un, name: 'ستاف تجربة', role: 'operations', password: pw, phone: '0101111' + String(Math.floor(Math.random() * 9000) + 1000), email: un + '@example.com', account_password: 'pw-qa-pw-adm' } });
  const s8 = await mkStaff('Abcd1234', 'qa-staff8');
  H.ok('PW-POLICY · إنشاء ستاف بـ٨ حروف بيترفض', s8.status === 400 && /16 حرف/.test(String(s8.body)), s8.status + ' ' + String(s8.body).slice(0, 140));
  const s16 = await mkStaff('Abcd1234Efgh5678', 'qa-staff16');
  H.ok('PW-POLICY · إنشاء ستاف بـ١٦ حرف بيعدّي', s16.status === 200, s16.status + ' ' + String(s16.body).slice(0, 140));

  // ٣) تعديل حساب أدمن بكلمة مرور ٨ يترفض (كان بيقبل ٨ برسالة ١٦)
  const target = H.db.prepare("SELECT id FROM users WHERE username='qa-staff16'").get();
  if (target) {
    const u8 = await H.call('PUT', '/api/users/' + target.id, { cookie: ck, body: { password: 'Abcd1234', account_password: 'pw-qa-pw-adm' } });
    H.ok('PW-POLICY · تعديل حساب ستاف بكلمة ٨ بيترفض', u8.status === 400 && /16 حرف/.test(String(u8.body)), u8.status + ' ' + String(u8.body).slice(0, 140));
  } else H.ok('PW-POLICY · تعديل حساب ستاف بكلمة ٨ بيترفض', false, 'الحساب مش موجود');

  // ٤) الإعداد بيغيّر الرقم: شريك ١٢ ⇒ عميل بـ٨ يترفض
  H.D.setSetting('password_policy', { partner: 12, staff: 16 });
  const c12 = await signup({ kind: 'client', name: 'عميل بعد الإعداد', phone: '01011110003', password: 'Abcd1234', email: 'p12@example.com', client_class: 'فرد', national_id: '29001011234522' }, '10.1.0.11');
  H.ok('PW-POLICY · بعد ما الإعداد بقى ١٢: عميل بـ٨ يترفض', c12.code === 400 && /12 حرف/.test(String(c12.out && c12.out.error)), c12.code + ' ' + String((c12.out || {}).error).slice(0, 120));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
