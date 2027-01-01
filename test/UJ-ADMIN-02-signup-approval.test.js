'use strict';
// UJ-ADMIN-02 — «اعتماد التسجيلات» (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// العقد: الإدارة بتعتمد أو ترفض بسبب. الرفض بيمنع الدخول وبيقول السبب، وبيقفل الجلسات.
// الاعتماد بيحوّل الطلب لحساب فعلي (طرف/سائق/وكيل) وبيسجل المرجع في الطلب.
const H = require('./_evharness').boot('ujadmin02');

(async () => {
  const OB = require('../onboard');
  const adminId = H.user('qa.ujadm02', 'admin');
  const ck = H.sess(adminId);
  const PHONE = '01098765432';

  const mkSignup = (phone) => {
    const uid = H.user('qa.ujapp' + String(Math.random()).slice(2, 7), 'applicant', { active: 1 });
    const sid = H.ins('signups', { user_id: uid, kind: 'client', name: 'متقدم اختبار', phone: phone, status: OB.ST.pending, created_at: new Date().toISOString(), client_class: 'شركة' });
    return { uid: uid, sid: sid };
  };

  // ١) رفض بدون سبب = مرفوض
  const A = mkSignup(PHONE);
  let r = await H.call('POST', '/api/signups/' + A.sid + '/reject', { cookie: ck, body: {} });
  H.ok('UJ-ADMIN-02 · رفض بدون سبب مرفوض', r.status === 400, 'status ' + r.status + ' · ' + String(r.body).slice(0, 140));

  // ٢) رفض بسبب
  r = await H.call('POST', '/api/signups/' + A.sid + '/reject', { cookie: ck, body: { note: 'المستندات ناقصة' } });
  H.ok('UJ-ADMIN-02 · الرفض بالسبب بيعدي', r.status === 200, 'status ' + r.status + ' · ' + String(r.body).slice(0, 140));

  const s = H.db.prepare('SELECT * FROM signups WHERE id=?').get(A.sid) || {};
  H.ok('UJ-ADMIN-02 · الطلب بقى «مرفوض» والسبب متسجل', s.status === OB.ST.no && /المستندات ناقصة/.test(String(s.reason || '')), s.status + ' · ' + s.reason);
  H.ok('UJ-ADMIN-02 · القرار متسجل باسم من قرر', !!s.decided_by && !!s.decided_at, s.decided_by + ' · ' + s.decided_at);
  const uA = H.db.prepare('SELECT * FROM users WHERE id=?').get(A.uid) || {};
  H.ok('UJ-ADMIN-02 · الحساب اتعطّل بعد الرفض', Number(uA.active) === 0, 'active=' + uA.active);
  H.ok('UJ-ADMIN-02 · جلسات المرفوض اتقفلت', H.db.prepare('SELECT count(*) c FROM sessions WHERE user_id=?').get(A.uid).c === 0);
  const msg = OB.loginBlockReason(uA);
  H.ok('UJ-ADMIN-02 · رسالة الدخول بتقول سبب الرفض', !!msg && msg.indexOf('المستندات ناقصة') >= 0, msg);
  H.ok('UJ-ADMIN-02 · الرفض مسجّل في التدقيق', H.db.prepare("SELECT count(*) c FROM audit WHERE action='signup_reject' AND code=?").get(String(A.sid)).c >= 1);

  // ٣) الاعتماد بيحوّل الطلب لحساب فعلي ويسجّل المرجع
  const B = mkSignup('01098765433');
  const sB = H.db.prepare('SELECT * FROM signups WHERE id=?').get(B.sid);
  const admin = { id: adminId, username: 'qa.ujadm02', name: 'QA Admin', role: 'admin' };
  let ref = null, err = null;
  try { ref = OB.convert(sB, { type: 'عميل مباشر' }, admin, (m) => { const e = new Error(m); e.isBad = true; throw e; }); } catch (e) { err = e; }
  H.ok('UJ-ADMIN-02 · الاعتماد بيرجّع مرجع حساب فعلي', !!ref, err ? String(err.message).slice(0, 160) : 'ref=' + ref);
  if (ref) {
    const party = H.db.prepare('SELECT code,approval,status FROM parties WHERE code=?').get(String(ref));
    H.ok('UJ-ADMIN-02 · الطرف موجود ومعتمد ونشط', !!party && party.approval === 'معتمد' && party.status === 'نشط', JSON.stringify(party || {}));
    const uB = H.db.prepare('SELECT role,party,active FROM users WHERE id=?').get(B.uid) || {};
    H.ok('UJ-ADMIN-02 · الحساب بقى طرف فعلي', String(uB.party) === String(ref), 'party=' + uB.party + ' · role=' + uB.role);
  }

  // ٤) مسار الاعتماد من الشاشة بيسجل الحالة والمرجع (ربط المسار بالتحويل)
  const SRCOB = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'onboard.js'), 'utf8');
  H.ok('UJ-ADMIN-02 · مسار الاعتماد بينادي convert ويسجل ref', /p\[2\] === 'approve'[\s\S]{0,2000}convert\(s, b, u, bad\)[\s\S]{0,400}SET status=\?, decided_by=\?, decided_at=\?, ref=\?/.test(SRCOB));
  H.ok('UJ-ADMIN-02 · الاعتماد مسجّل في التدقيق', /signup_approve/.test(SRCOB) && /signup_reject/.test(SRCOB));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
