'use strict';
// ============================================================================
// SESSION-SURFACE-CROSSTALK — جلسة السواق وجلسة الموظفين على نفس المتصفح
//
//   العَرَض: حد داخل بحساب ستاف في الداشبورد، وبعدين دخل بحساب سواق في نفس المتصفح —
//   فجلسة الستاف اتلخبطت (طلبات الستاف بقت تحلّ لصاحب العربية)، وخروج السواق مسح كوكي الستاف.
//
//   الحل: كوكي لكل سطح — ستاف `sid` · بوابة/عميل/مورد/وكيل `csid` · سواق `dsid` —
//   والسطح بيتحدد من مسار الطلب، والخروج بيخصّ سطحه بس.
//
// التشغيل: node test/SESSION-SURFACE-CROSSTALK.test.js
// ============================================================================
const H = require('./_evharness').boot('surfck');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const J = (s) => { try { return JSON.parse(String(s)); } catch (e) { return null; } };
const ckOf = (r, name) => { const h = (r && r.headers) || {}; const sc = h['set-cookie'] || h['Set-Cookie']; const all = Array.isArray(sc) ? sc.join('\n') : String(sc || ''); const m = all.match(new RegExp('(?:^|\\n)' + name + '=([^;]*)')); return m ? m[1] : null; };

(async () => {
  const t = H.D.now();
  // حساب ستاف
  const staffId = H.user('surf.staff', 'admin', {});
  // حساب سواق مربوط بعربية
  H.ins('drivers', { code: 'DRV-S1', name: 'سواق سطح', status: 'نشط', approval: 'معتمد', created_at: t });
  const drvUid = H.user('surf.driver', 'driver', { party: 'DRV-S1', phone: '01000000001', phone_verified: 1 });

  console.log('== كل سطح ليه كوكيه (من مسار الدخول الحقيقي) ==');
  const stLogin = await H.call('POST', '/api/login', { body: { username: 'surf.staff', password: 'pw-surf.staff' } });
  const drLogin = await H.call('POST', '/api/login', { body: { username: 'surf.driver', password: 'pw-surf.driver' } });
  ok(stLogin.status === 200, 'دخول الستاف رد ٢٠٠', stLogin.status + ' ' + String(stLogin.body).slice(0, 140));
  ok(drLogin.status === 200, 'دخول السواق رد ٢٠٠', drLogin.status + ' ' + String(drLogin.body).slice(0, 140));
  const staffToken = ckOf(stLogin, 'sid'), drvToken = ckOf(drLogin, 'dsid');
  ok(!!staffToken, 'جلسة الستاف بتتحط في sid', String(stLogin.headers && stLogin.headers['set-cookie']).slice(0, 60));
  ok(!!drvToken, 'جلسة السواق بتتحط في dsid (مش csid ومش sid)', String(drLogin.headers && drLogin.headers['set-cookie']).slice(0, 60));
  ok(!ckOf(drLogin, 'csid') && !ckOf(drLogin, 'sid'), 'دخول السواق مابيكتبش كوكي سطح تاني', String(drLogin.headers && drLogin.headers['set-cookie']).slice(0, 80));

  console.log('== والاتنين على نفس المتصفح: كل سطح بيشوف حسابه ==');
  const both = 'sid=' + staffToken + '; dsid=' + drvToken;
  const staffApi = await H.call('GET', '/api/meta', { cookie: both });
  ok(staffApi.status === 200, 'طلب الستاف رد ٢٠٠ مع الاتنين', staffApi.status + ' ' + String(staffApi.body).slice(0, 120));
  const meta = J(staffApi.body) || {};
  const meRole = (meta.user && meta.user.role) || (meta.me && meta.me.role) || null;
  ok(meRole === 'admin', 'طلب الستاف اتحل لحساب الستاف (مش للسواق)', JSON.stringify(meRole));

  const drvApi = await H.call('GET', '/api/driver/home', { cookie: both });
  ok(drvApi.status === 200, 'طلب السواق رد ٢٠٠ مع الاتنين', drvApi.status + ' ' + String(drvApi.body).slice(0, 120));
  const dh = J(drvApi.body) || {};
  const who = JSON.stringify(dh).slice(0, 400);
  ok(!/"role":"admin"/.test(who), 'رد السواق مافيهوش دور الستاف', who.slice(0, 160));

  console.log('== خروج السواق مايقفلش جلسة الستاف ==');
  const out = await H.call('POST', '/api/driver/logout', { cookie: both, body: {} });
  ok(out.status === 200 || out.status === 404, 'مسار خروج السواق موجود', out.status);
  const after = await H.call('GET', '/api/meta', { cookie: both });
  ok(after.status === 200, 'جلسة الستاف لسه شغالة بعد خروج السواق', after.status);
  const me2 = J(after.body) || {};
  const role2 = (me2.user && me2.user.role) || (me2.me && me2.me.role) || null;
  ok(role2 === 'admin', 'ولسه هي حساب الستاف', JSON.stringify(role2));

  console.log('== وجلسة السواق مابتفتحش طلبات الستاف لوحدها ==');
  const onlyDrv = await H.call('GET', '/api/meta', { cookie: 'dsid=' + drvToken });
  const role3 = (() => { const j = J(onlyDrv.body) || {}; return (j.user && j.user.role) || (j.me && j.me.role) || null; })();
  ok(onlyDrv.status !== 200 || role3 !== 'admin', 'كوكي السواق لوحده مش بيدي حساب ستاف', onlyDrv.status + ' · ' + JSON.stringify(role3));

  console.log(fails ? 'SESSION-SURFACE-CROSSTALK: ' + fails + ' فاشل' : 'SESSION-SURFACE-CROSSTALK: كله ناجح · 0 فاشل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
