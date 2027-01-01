'use strict';
// ============================================================================
// test/portal-login-active-vs-suspended.test.js
//   عيب حرج ٢٨ ديسمبر ٢٠٢٦: portal.js `loginBlockReason` كان بيمنع الدخول لما الطرف **نشط**
//   (isActive بدل isInactive) — يعني كل عميل نشط بياخد «الحساب موقوف» ومش بيدخل.
//   التيست بيضرب `/api/login` الحقيقي (سيرفر في-العملية): نشط ⇒ ٢٠٠ · موقوف ⇒ ٤٠٣،
//   وبيتحقق إن المحاولة المرفوضة مابتعملش جلسة أصلًا.
//   node test/portal-login-active-vs-suspended.test.js
// ============================================================================
const H = require('./_evharness').boot('login-block');
const D = require('../db');
const PT = require('../portal');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

(async () => {
  D.setSetting('portal_login_otp', false);
  D.setSetting('device_single_account', false);
  H.ins('parties', { code: 'CL-LB', name: 'عميل حارس الدخول', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const uid = H.user('lb_client', 'portal', { party: 'CL-LB', perms: JSON.stringify({ owner: true }) });
  const setStatus = (s) => D.db.prepare('UPDATE parties SET status=? WHERE code=?').run(String(s), 'CL-LB');
  const row = () => D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const login = () => H.call('POST', '/api/login', { headers: { 'x-app-area': 'client' }, body: { username: 'lb_client', password: 'pw-lb_client', remember: 1 } });
  const sessCookie = (r) => { const sc = r.headers['set-cookie'] || r.headers['Set-Cookie'] || []; const arr = Array.isArray(sc) ? sc : [sc]; return arr.map((c) => String(c).split('=')[0]); };

  // ١) الطرف النشط بيدخل — ده اللي كان مكسور
  setStatus('نشط');
  let r = await login();
  ok(r.status === 200, '١) طرف نشط ⇒ الدخول ٢٠٠', r.status + ' ' + r.body.slice(0, 120));
  ok(PT.loginBlockReason(row()) === null, '١) loginBlockReason للطرف النشط = null', PT.loginBlockReason(row()));
  const names = sessCookie(r);
  ok(names.includes('csid'), '١) الدخول الناجح بيحطّ كوكي جلسة', names.join(','));

  // ٢) وقف الطرف ⇒ ٤٠٣ برسالة الوقف
  setStatus('موقوف');
  r = await login();
  ok(r.status === 403, '٢) طرف موقوف ⇒ ٤٠٣', r.status + ' ' + r.body.slice(0, 120));
  ok(/موقوف/.test(String((r.json || {}).error || '')), '٢) الرسالة بتقول «موقوف»', (r.json || {}).error);
  ok(/الحساب موقوف/.test(String(PT.loginBlockReason(row()))), '٢) السبب من loginBlockReason', PT.loginBlockReason(row()));

  // ٣) المحاولة المرفوضة مابتعملش جلسة
  ok(!sessCookie(r).includes('csid'), '٣) الرد المرفوض مابيحطّش كوكي جلسة', sessCookie(r).join(','));
  const me = await H.call('GET', '/api/me');
  ok(me.status === 401 || me.status === 403, '٣) من غير جلسة /api/me مابيرجّعش حساب', me.status);

  // ٤) صيغة تانية للوقف («غير نشط») بتتقفل زي «موقوف»
  setStatus('غير نشط');
  r = await login();
  ok(r.status === 403, '٤) «غير نشط» ⇒ ٤٠٣', r.status);

  // ٥) الرجوع للنشاط بيرجّع الدخول
  setStatus('نشط');
  r = await login();
  ok(r.status === 200, '٥) رجّعته نشط ⇒ الدخول ٢٠٠ تاني', r.status + ' ' + r.body.slice(0, 120));

  // ٦) حالة فاضية = مش وقف صريح ⇒ مفيش منع (القرار مكتوب في portal.js)
  setStatus('');
  ok(PT.loginBlockReason(row()) === null, '٦) حالة الطرف فاضية ⇒ مفيش منع دخول', PT.loginBlockReason(row()));
  setStatus('نشط');

  // ٧) نفس القاعدة للسواق: موقوف ⇒ منع · نشط ⇒ مفيش منع
  H.ins('drivers', { code: 'DR-LGN', name: 'سواق دخول', status: 'موقوف', user_id: String(uid) });
  ok(/السائق موقوف/.test(String(PT.loginBlockReason(row()))), '٧) سائق موقوف ⇒ منع الدخول', PT.loginBlockReason(row()));
  D.db.prepare("UPDATE drivers SET status='نشط' WHERE code='DR-LGN'").run();
  ok(PT.loginBlockReason(row()) === null, '٧) سائق نشط ⇒ مفيش منع', PT.loginBlockReason(row()));

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
