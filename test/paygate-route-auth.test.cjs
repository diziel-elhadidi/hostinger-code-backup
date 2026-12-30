'use strict';
// PAYGATE-ROUTE-AUTH — القايمة في paygateauth.js لازم تحكم الراوت الحقيقي، مش تبقى ديكور.
//   ١) ٤ (admin بس مش في القايمة) ⇒ ٤٠٣ من الراوت، والإعداد مايتغيرش
//   ٢) ٤٠٣ بيتسجل في التدقيق (pay_gate_mode_denied)
//   ٣) ٣ (elhadidi) ⇒ ٢٠٠ والإعداد بيتغير
//   ٤) ١٥٩ (melhadidi) ⇒ ٢٠٠ والإعداد بيتغير
//   على faf21856: ٤ بياخد ٢٠٠ والإعداد بيتغير — الفحص بيفشل.
//   node test/paygate-route-auth.test.cjs
const N = require('./_named')('PAYGATE-ROUTE-AUTH');
const H = require('./_evharness').boot('paygate-route');
const modeOf = (k) => String((H.D.getSettings() || {})[k] || '');
(async () => {
  const u3 = H.user('elhadidi', 'admin', { id: 3 });
  const u159 = H.user('melhadidi', 'admin', { id: 159 });
  const u4 = H.user('melhadidi93', 'admin', { id: 4 });   // active=1 عن قصد: عايزين ٤٠٣ من البوابة مش من تعطيل الحساب
  const c3 = H.sess(u3), c159 = H.sess(u159), c4 = H.sess(u4);
  for (const nm of ['elhadidi', 'melhadidi', 'melhadidi93']) { try { require('../caps').grant({ subject: nm, cap: 'it:settings', by: 'qa', until: new Date(Date.now() + 30 * 86400000).toISOString(), note: 'test' }); } catch (e) {} }
  H.D.setSetting('load_pay_gate_mode', 'block');

  const r4 = await H.call('PUT', '/api/settings', { cookie: c4, body: { load_pay_gate_mode: 'off' } });
  N.ok(Number(r4.status) === 403, 'حساب ٤ مش في القايمة ⇒ ٤٠٣ من الراوت', r4.status + ' ' + String(r4.body || '').slice(0, 140));
  N.ok(modeOf('load_pay_gate_mode') === 'block', 'الإعداد ماتغيرش بعد محاولة ٤', modeOf('load_pay_gate_mode'));
  const a = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='pay_gate_mode_denied'").get();
  N.ok(a.c > 0, 'محاولة ٤ اتسجلت في التدقيق (pay_gate_mode_denied)', JSON.stringify(a));

  const r3 = await H.call('PUT', '/api/settings', { cookie: c3, body: { load_pay_gate_mode: 'warn' } });
  N.ok(Number(r3.status) === 200, 'حساب ٣ مصرّح له ⇒ ٢٠٠', r3.status + ' ' + String(r3.body || '').slice(0, 140));
  N.ok(modeOf('load_pay_gate_mode') === 'warn', '٣ غيّر الإعداد فعلًا', modeOf('load_pay_gate_mode'));

  const r159 = await H.call('PUT', '/api/settings', { cookie: c159, body: { load_pay_gate_mode: 'off' } });
  N.ok(Number(r159.status) === 200, 'حساب ١٥٩ مصرّح له ⇒ ٢٠٠', r159.status + ' ' + String(r159.body || '').slice(0, 140));
  N.ok(modeOf('load_pay_gate_mode') === 'off', '١٥٩ غيّر الإعداد فعلًا', modeOf('load_pay_gate_mode'));

  N.done();
})();
