'use strict';
// test/gate-modes-settable.test.js — بوابة بتقرا إعداد مش مسموح بكتابته = بوابة مطفية في المنتج.
// الدرس اللي وكيل البوابة أكده: مفتاح في KNOWN من غير معالج حفظ = ٢٠٠ كاذبة. فالتيست هنا HTTP حقيقي:
// بيكتب المفتاح، وبيقرا إنه اتحفظ فعلًا، وبيتأكد إن القيمة الغلط بترجع ٤٠٠، والمفتاح المجهول بيفشل.
const H = require('./_evharness').boot('gatemodes');
const D = H.D;
const KEYS = ['move_pay_gate_mode', 'load_pay_gate_mode', 'payout_gate_mode', 'payplan_gate_mode'];

(async () => {
  // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد + مراجعة كلود): بوابات الفلوس بقت على قايمة paygateauth (seed [3,159]).
  // الحساب اللي عليه منحة it:settings لوحده مابيغيّرش وضع بوابة فلوس — بقى ٤٠٣، وده اللي بيتأكد تحت.
  // الفحص هنا بيفضل زي ما هو (الكتابة ٢٠٠ · القيمة بتتحفظ · الغلط ٤٠٠ · المجهول ٤٠٠) بس بحساب مصرّح له فعلًا.
  const uAuth = H.user('elhadidi', 'admin', { id: 3, email_verified: 1 });
  const u = H.user('qa-gm-admin', 'admin', { email_verified: 1 });
  const ck = H.sess(uAuth);
  for (const _nm of ['qa-gm-admin', 'elhadidi']) { try { require('../caps').grant({ subject: _nm, cap: 'it:settings', by: 'qa', until: new Date(Date.now() + 30 * 86400000).toISOString(), note: 'test' }); } catch (e) { console.log('grant seed: ' + e.message); } }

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

  // الحساب اللي عليه منحة it:settings بس (مش في قايمة paygateauth) ⇒ ٤٠٣ على وضع بوابة فلوس
  const ckCap = H.sess(u);
  const den = await H.call('PUT', '/api/settings', { cookie: ckCap, body: { load_pay_gate_mode: 'off' } });
  H.ok('منحة it:settings لوحدها مش كفاية لتغيير وضع بوابة فلوس → ٤٠٣', den.status === 403, 'status ' + den.status);
  H.ok('والإعداد مالمسش', String((D.getSettings() || {}).load_pay_gate_mode) === 'block', String((D.getSettings() || {}).load_pay_gate_mode));
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
