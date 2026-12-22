'use strict';
// test/gate-modes-settable.test.js — بوابة بتقرا إعداد مش مسموح بكتابته = بوابة مطفية في المنتج.
// الدرس اللي وكيل البوابة أكده: مفتاح في KNOWN من غير معالج حفظ = ٢٠٠ كاذبة. فالتيست هنا HTTP حقيقي:
// بيكتب المفتاح، وبيقرا إنه اتحفظ فعلًا، وبيتأكد إن القيمة الغلط بترجع ٤٠٠، والمفتاح المجهول بيفشل.
const H = require('./_evharness').boot('gatemodes');
const D = H.D;
const KEYS = ['move_pay_gate_mode', 'load_pay_gate_mode', 'payout_gate_mode', 'payplan_gate_mode'];

(async () => {
  const u = H.user('qa-gm-admin', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  try { require('../caps').grant({ subject: 'qa-gm-admin', cap: 'it:settings', by: 'qa', until: new Date(Date.now() + 30 * 86400000).toISOString(), note: 'test' }); } catch (e) { console.log('grant seed: ' + e.message); }

  for (const k of KEYS) {
    const r = await H.call('PUT', '/api/settings', { cookie: ck, body: { [k]: 'block' } });
    const saved = String((D.getSettings() || {})[k] || '');
    H.ok(k + ': الكتابة بترجع ٢٠٠', r.status === 200, 'status ' + r.status + ' ' + String(r.body).slice(0, 120));
    H.ok(k + ': واتحفظت فعلًا (مش ٢٠٠ كاذبة)', saved === 'block', 'المحفوظ: "' + saved + '"');
  }

  const bad = await H.call('PUT', '/api/settings', { cookie: ck, body: { move_pay_gate_mode: 'banana' } });
  H.ok('قيمة غلط → ٤٠٠', bad.status === 400, 'status ' + bad.status);
  H.ok('والقيمة القديمة مالمستش', String((D.getSettings() || {}).move_pay_gate_mode) === 'block', String((D.getSettings() || {}).move_pay_gate_mode));

  const unk = await H.call('PUT', '/api/settings', { cookie: ck, body: { not_a_real_key_zzz: 1 } });
  H.ok('مفتاح مجهول → ٤٠٠ (مش ٢٠٠ كاذبة)', unk.status === 400, 'status ' + unk.status);
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
