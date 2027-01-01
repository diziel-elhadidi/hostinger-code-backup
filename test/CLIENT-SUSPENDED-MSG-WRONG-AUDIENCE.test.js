'use strict';
// ١ يناير ٢٠٢٧: كان بيسجل من غير إيميل · القرار ٣١ ديسمبر خلّى الإيميل إجباري — اتظبط على القرار الحالي.
// ============================================================================
// test/CLIENT-SUSPENDED-MSG-WRONG-AUDIENCE.test.js
//   البند: نص «الحساب موقوف» كان موجّه لصاحب حساب قديم بس («وقف الحساب معناه وقف الدخول — كلّم
//   الشركة»)، والعميل الجديد اللي لسه مسجّل ماكانش يعرف إن حسابه مستني تفعيل ولا يعمل إيه.
//   المطلوب: نص واحد يخاطب الجمهورين — الجديد يعرف إنه مستني تفعيل ومش محتاج يعمل حاجة،
//   والقديم/المقفول يلاقي قناة تواصل، ونسخة إنجليزية معاه.
//   الدليل: (١) النص نفسه، (٢) سلوك /api/login الحقيقي على طرف موقوف، (٣) نفس النص على عميل
//   اتسجل جديد وبعدها اتوقف — يعني الجمهور الجديد متغطي في المسار الحقيقي.
//   node test/CLIENT-SUSPENDED-MSG-WRONG-AUDIENCE.test.js
// ============================================================================
const N = require('./_named')('CLIENT-SUSPENDED-MSG-WRONG-AUDIENCE');
const H = require('./_evharness').boot('suspmsg');

(async () => {
  const PT = require('../portal');
  const ET = require('../errtext');
  const MSG = String(PT.SUSPENDED_CLIENT_MSG || '');

  // ---- ١) النص بيخاطب الجمهورين ----
  N.ok(MSG.length > 0, '١) فيه نص وقف مركزي في portal.js', MSG.slice(0, 80));
  N.ok(/لسه مسجّل جديد/.test(MSG), '١) النص بيسمّي العميل الجديد صريح', MSG);
  N.ok(/مستني تفعيل/.test(MSG), '١) وبيقول للجديد إن حسابه مستني تفعيل الشركة', MSG);
  N.ok(/مش محتاج تعمل حاجة/.test(MSG), '١) وبيقول له إنه مش محتاج يعمل حاجة (مش رسالة طريق مسدود)', MSG);
  N.ok(/حسابك قديم|مقفول/.test(MSG), '١) وبيغطي صاحب الحساب القديم/المقفول', MSG);
  N.ok(/info@diziel\.com/.test(MSG), '١) وفيه قناة تواصل مكتوبة (إيميل الشركة)', MSG);
  N.ok(!/وقف الحساب معناه وقف الدخول/.test(MSG), '١) النص القديم اللي كان لجمهور واحد اتشال', MSG);
  N.ok(!/01068817128|\+2010068817128/.test(MSG), '١) مفيش موبايل شخصي في نص خطأ (قرار محمد)', MSG);

  // ---- ٢) النسخة الإنجليزية موجودة ومعناها مطابق ----
  const EN = String(ET.en(MSG) || '');
  N.ok(EN.length > 0, '٢) فيه مقابل إنجليزي في errtext.js', EN.slice(0, 60));
  N.ok(/suspended/i.test(EN) && /activat/i.test(EN), '٢) الإنجليزي بيقول suspended + تفعيل', EN.slice(0, 120));
  N.ok(/info@diziel\.com/.test(EN), '٢) والإنجليزي فيه نفس قناة التواصل', EN.slice(0, 160));

  // ---- ٣) السلوك على السيرفر: طرف قديم موقوف ----
  H.ins('parties', { code: 'CL-SM1', name: 'عميل موقوف قديم', type: 'عميل مباشر', status: 'موقوف', approval: 'معتمد' });
  H.user('sm_old', 'portal', { party: 'CL-SM1', perms: JSON.stringify({ owner: true }) });
  let r = await H.call('POST', '/api/login', { headers: { 'x-app-area': 'client' }, body: { username: 'sm_old', password: 'pw-sm_old', remember: 1 } });
  N.ok(r.status === 403, '٣) طرف موقوف ⇒ الدخول ٤٠٣', r.status + ' ' + String(r.body).slice(0, 120));
  const err1 = String((r.json || {}).error || '');
  N.ok(err1 === MSG, '٣) الرسالة الراجعة هي النص الجديد بالحرف', err1.slice(0, 80));
  N.ok(/لسه مسجّل جديد/.test(err1), '٣) والرد نفسه فيه إرشاد العميل الجديد', err1.slice(0, 120));
  const en1 = String((r.json || {}).error_en || '');
  N.ok(/suspended/i.test(en1), '٣) الرد فيه error_en إنجليزي', en1.slice(0, 80));

  // ---- ٤) السلوك على عميل اتسجل جديد وبعدها اتوقف (الجمهور اللي كان ضايع) ----
  const phone = '01000000951';
  const su = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل جديد موقوف', phone, email: 'susp.aud@ex.com', password: 'secret123', client_class: 'فرد', national_id: '29001011234507', accept_terms: true } });
  N.ok(su.status === 200, '٤) تسجيل عميل جديد ٢٠٠', su.status + ' ' + String(su.body).slice(0, 160));
  const urow = H.db.prepare('SELECT id, party, role FROM users WHERE phone=?').get(phone) || {};
  N.ok(!!urow.party && urow.role === 'portal', '٤) الحساب الجديد اتربط بطرف ودوره portal', JSON.stringify(urow));
  const _upd = H.D.withTest(() => H.db.prepare('UPDATE parties SET status=?, is_test=0 WHERE code=?').run('موقوف', String(urow.party)));
  H.D.bump();
  r = await H.call('POST', '/api/login', { headers: { 'x-app-area': 'client' }, body: { username: phone, password: 'secret123', remember: 1 } });
  N.ok(r.status === 403, '٤) العميل الجديد بعد الوقف ⇒ الدخول ٤٠٣', r.status + ' ' + String(r.body).slice(0, 120));
  const err2 = String((r.json || {}).error || '');
  N.ok(err2 === MSG, '٤) وبياخد نفس النص اللي بيشرح له التفعيل', err2.slice(0, 120));

  // ---- ٥) مفيش كسر لحالات تانية: سواق موقوف ليه رسالته ----
  H.ins('drivers', { code: 'DR-SM1', name: 'سواق موقوف', status: 'موقوف' });
  const du = H.user('sm_drv', 'driver', {});
  try { H.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(du, 'DR-SM1'); } catch (e) { }
  const drow = H.db.prepare('SELECT * FROM users WHERE id=?').get(du);
  const why = String(PT.loginBlockReason(drow) || '');
  N.ok(/السائق|سواق/.test(why) && why !== MSG, '٥) رسالة السواق الموقوف فضلت خاصة بيه', why.slice(0, 60));

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', e && e.message); N.done(); });
