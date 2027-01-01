'use strict';
// ============================================================================
// UJ-VR-02 — كود الدعوة: من إصدار الكود لحد الحساب اللي بيتعمل بيه
//   node test/uj-vr-02-invite-lifecycle.test.js
//
// اللي البند بيقيسه (مسار المستخدم): كود الدعوة هو اللي بيحدد نوع الحساب،
// بيتقرا من صفحة /join قبل التسجيل، بيتستهلك مرة واحدة على الحساب، والكود
// الغلط/المنتهي بيترفض برسالة مفهومة. وكود الإحالة الشخصي بيتحفظ على الحساب
// الجديد ويربطه بصاحبه.
// ============================================================================
const H = require('./_evharness').boot('vr02');
const D = H.D;

const ok = H.ok;
const row = (sql, ...a) => D.db.prepare(sql).get(...a);
const all = (sql, ...a) => D.db.prepare(sql).all(...a);

(async () => {
try {
  const admin = H.user('vr02owner', 'admin');
  H.ins('owner_accounts', { username: 'vr02owner', decision_txt: 'owner', set_by: 'test', at: '2027-01-01' });
  const sales = H.user('vr02sales', 'sales');
  const ownerCk = H.sess(admin), salesCk = H.sess(sales);

  // ---------- ١) إنشاء الحملة: المالك بس ----------
  const denied = await H.call('POST', '/api/invite-campaigns', { cookie: salesCk, body: { name: 'حملة تجريبية', kind: 'driver', count: 2 } });
  ok(denied.status === 403, '١) غير المالك مايعملش حملة دعوة (403)', denied.status);

  const c1 = await H.call('POST', '/api/invite-campaigns', { cookie: ownerCk, body: { name: 'حملة سائقين ١ يناير', kind: 'driver', count: 2, days: 30 } });
  ok(c1.status === 200 && (c1.json.links || c1.json.codes || []).length === 2, '٢) المالك ينشئ حملة سائقين بكودين وصلاحية ٣٠ يوم', c1.status + ' ' + JSON.stringify(c1.json).slice(0, 160));
  const links = c1.json.links || c1.json.codes || [];
  const code1 = typeof links[0] === 'string' ? links[0] : (links[0] || {}).code;
  const code2 = typeof links[1] === 'string' ? links[1] : (links[1] || {}).code;
  ok(!!code1 && !!code2 && code1 !== code2, '٣) الكودين مختلفين وغير قابلين للتخمين', code1 + ' / ' + code2);
  const exp = row('SELECT expires_at FROM invite_links WHERE code=?', code1);
  ok(!!exp && !!exp.expires_at, '٤) الكود له صلاحية محفوظة (expires_at)', exp && exp.expires_at);

  // ---------- ٢) مدخلات الحملة الغلط ----------
  const b1 = await H.call('POST', '/api/invite-campaigns', { cookie: ownerCk, body: { name: 'صلاحية صفر', kind: 'driver', count: 1, days: 0 } });
  ok(b1.status === 400 && /صلاحية/.test(b1.json.error || ''), '٥) صلاحية صفر يوم = ٤٠٠', b1.status + ' ' + (b1.json && b1.json.error));
  const b2 = await H.call('POST', '/api/invite-campaigns', { cookie: ownerCk, body: { name: 'عدد صفر', kind: 'driver', count: 0 } });
  ok(b2.status === 400 && /عدد/.test(b2.json.error || ''), '٦) عدد لينكات صفر = ٤٠٠', b2.status + ' ' + (b2.json && b2.json.error));
  const b3 = await H.call('POST', '/api/invite-campaigns', { cookie: ownerCk, body: { name: 'نوع غلط', kind: 'nonsense', count: 1 } });
  ok(b3.status === 400 && /نوع المستخدم/.test(b3.json.error || ''), '٧) نوع مستخدم غير معروف = ٤٠٠', b3.status + ' ' + (b3.json && b3.json.error));

  // ---------- ٣) الصفحة العامة /join: الكود بيتقرا قبل التسجيل ----------
  const j1 = await H.call('GET', '/api/public/join/' + code1);
  ok(j1.status === 200 && j1.json.kind === 'driver' && j1.json.used === false, '٨) صفحة الدعوة بتقول النوع (سائق) وإن الكود لسه ما استُهلكش', j1.status + ' ' + JSON.stringify(j1.json).slice(0, 140));
  const jBad = await H.call('GET', '/api/public/join/zzzzzzzz');
  ok(jBad.status === 404, '٩) كود مش موجود = ٤٠٤', jBad.status);

  // ---------- ٤) التسجيل بكود الدعوة: النوع من الكود مش من الفورم ----------
  const su1 = await H.call('POST', '/api/signup', { body: { invite: code1, kind: 'client', name: 'سائق مدعو تجريبي', phone: '01020000001', email: 'vr02-drv@example.test', password: 'Passw0rd!x', accept_terms: true } });
  ok(su1.status === 200 && su1.json.need_email_otp === true, '١٠) التسجيل بكود الدعوة بيمشي (كود إيميل)', su1.status + ' ' + JSON.stringify(su1.json).slice(0, 140));
  const u1 = row("SELECT * FROM users WHERE email='vr02-drv@example.test'");
  const s1 = u1 ? row('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1', u1.id) : null;
  ok(!!s1 && s1.kind === 'driver', '١١) نوع الحساب جاي من الكود (سائق) رغم إن الفورم بعت client', s1 && s1.kind);
  const l1 = row('SELECT * FROM invite_links WHERE code=?', code1);
  ok(!!l1 && !!l1.signup_at && +l1.user_id === +u1.id, '١٢) الكود اتستهلك على الحساب (signup_at + user_id)', l1 && (l1.signup_at + ' / ' + l1.user_id));
  const j2 = await H.call('GET', '/api/public/join/' + code1);
  ok(j2.status === 200 && j2.json.used === true, '١٣) صفحة الدعوة بقت تقول إن الكود استُهلك', j2.status + ' ' + JSON.stringify(j2.json).slice(0, 100));

  // ---------- ٥) الكود الغلط والمنتهي ----------
  const suBad = await H.call('POST', '/api/signup', { body: { invite: 'zzzzzzzz', name: 'بكود غلط', phone: '01020000002', email: 'vr02-bad@example.test', password: 'Passw0rd!x', accept_terms: true } });
  ok(suBad.status === 400 && /كود الدعوة/.test(suBad.json.error || ''), '١٤) التسجيل بكود مش موجود = ٤٠٠', suBad.status + ' ' + (suBad.json && suBad.json.error));
  D.db.prepare("UPDATE invite_links SET expires_at='2020-01-01T00:00:00.000Z' WHERE code=?").run(code2);
  const jExp = await H.call('GET', '/api/public/join/' + code2);
  ok(jExp.status === 410 && jExp.json.expired === true, '١٥) كود منتهي في صفحة الدعوة = ٤١٠ «انتهت صلاحيته» مش ٤٠٤', jExp.status + ' ' + JSON.stringify(jExp.json).slice(0, 120));
  const suExp = await H.call('POST', '/api/signup', { body: { invite: code2, name: 'بكود منتهي', phone: '01020000003', email: 'vr02-exp@example.test', password: 'Passw0rd!x', accept_terms: true } });
  ok(suExp.status === 400 && /كود الدعوة/.test(suExp.json.error || ''), '١٦) التسجيل بكود منتهي = ٤٠٠', suExp.status + ' ' + (suExp.json && suExp.json.error));

  // ---------- ٦) كود الإحالة الشخصي ----------
  const referrer = H.user('vr02ref', 'portal', { phone: '01020000010' });
  const myCode = require('../referral').myCode(referrer);
  ok(!!myCode && String(myCode).length >= 4, '١٧) لكل حساب كود إحالة شخصي بيتولد مع الحساب', myCode);
  const su2 = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل بكود إحالة', phone: '01020000011', email: 'vr02-referred@example.test', password: 'Passw0rd!x', accept_terms: true, client_class: 'فرد', national_id: '29001011234567', ref_code: myCode } });
  ok(su2.status === 200, '١٨) التسجيل بكود إحالة شخصي بيمشي', su2.status + ' ' + JSON.stringify(su2.json || {}).slice(0, 120));
  const u2 = row("SELECT * FROM users WHERE email='vr02-referred@example.test'");
  ok(!!u2 && +u2.referrer_user === +referrer && u2.ref_code === myCode, '١٩) الحساب الجديد اتربط بصاحب الكود (referrer_user + ref_code)', u2 && (u2.referrer_user + ' / ' + u2.ref_code));
  const su3 = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل بكود غلط', phone: '01020000012', email: 'vr02-refbad@example.test', password: 'Passw0rd!x', accept_terms: true, client_class: 'فرد', national_id: '29001011234567', ref_code: 'ZZZZZZ' } });
  ok(su3.status === 400 && !row("SELECT 1 FROM users WHERE email='vr02-refbad@example.test'"), '٢٠) كود إحالة غلط = ٤٠٠ والحساب ما بيتعملش', su3.status + ' ' + (su3.json && su3.json.error));

  // ---------- ٧) أكواد الشركة: إصدار → تحقق → استهلاك مرة واحدة ----------
  const CD = require('../codes');
  const iss = CD.issue({ kind: 'supplier', phone: '01020000013', by: 'vr02owner' });
  ok(!!iss && !!iss.code, '٢١) إصدار كود شركة لمورد برقمه', iss && iss.code);
  let wrongKind = null; try { CD.verify({ code: iss.code, phone: '01020000013', kind: 'driver' }); } catch (e) { wrongKind = e.message; }
  ok(!!wrongKind, '٢٢) الكود مايتحققش لنوع حساب تاني', wrongKind);
  let wrongPhone = null; try { CD.verify({ code: iss.code, phone: '01020000099', kind: 'supplier' }); } catch (e) { wrongPhone = e.message; }
  ok(!!wrongPhone, '٢٣) الكود مايتحققش لرقم تاني', wrongPhone);
  const v1 = CD.verify({ code: iss.code, phone: '01020000013', kind: 'supplier' });
  ok(!!v1 && !!v1.id, '٢٤) الكود بيتحقق للرقم والنوع الصح ويرجّع صفه', JSON.stringify(v1).slice(0, 120));
  CD.consume(v1.id, { phone: '01020000013' });
  let used = null; try { CD.verify({ code: iss.code, phone: '01020000013', kind: 'supplier' }); } catch (e) { used = e.message; }
  ok(!!used, '٢٥) الكود المستهلك مايتحققش تاني', used);
} catch (e) {
  ok(false, 'استثناء غير متوقع', e && e.stack || e);
}
H.done();
})();
