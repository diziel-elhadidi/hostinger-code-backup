'use strict';
// SEED-DATA-NOT-FLAGGED-TEST (نصف الكود) — فحص orphans في /api/health كان بيعدّ الحسابات المعطّلة،
// فحساب واحد معطّل بلا طرف بيخلّي الحالة degraded للأبد. الحساب المعطّل مش شغّال ⇒ مش من حقه يوقّف الحالة.
const H = require('./_evharness').boot('orphans');
const HC = require('../health')._checks;

(async () => {
  // ١) حساب معطّل طرفه مش موجود ⇒ مفيش degraded
  H.ins('users', { username: 'qa-off', name: 'معطّل', role: 'portal', party: 'C-GONE-OFF', active: 0, salt: 's', hash: 'h', must_change: 0 });
  H.ins('users', { username: 'qa-on', name: 'شغّال', role: 'portal', party: 'C-GONE-ON', active: 1, salt: 's', hash: 'h', must_change: 0 });
  const r1 = HC.orphansCheck(H.D);
  const codes = (r1.codes || []).map((x) => String(x.code));
  H.ok('SEED-DATA · حساب معطّل بلا طرف مش بيخلّي الحالة degraded', !codes.includes('C-GONE-OFF'), JSON.stringify(codes));
  H.ok('SEED-DATA · الحساب الشغّال بلا طرف لسه بيتمسك (الفحص ما اتلغاش)', codes.includes('C-GONE-ON'), JSON.stringify(codes));
  H.ok('SEED-DATA · الحالة warn بسبب الحساب الشغّال', r1.status === 'warn', r1.status);

  // ٢) تعطيل الحساب الشغّال ⇒ الحالة ترجع ok
  // (أمر main ٢٠٢٣-١٢: الحالة الصح ok مش up — serve بيفلتر status !== ok، فـup كانت بتخلي فحص سليم = degraded)
  H.db.prepare("UPDATE users SET active=0 WHERE username='qa-on'").run();
  const r2 = HC.orphansCheck(H.D);
  H.ok('SEED-DATA · بعد تعطيل آخر حساب ⇒ الحالة ok', r2.status === 'ok', JSON.stringify(r2).slice(0, 160));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
