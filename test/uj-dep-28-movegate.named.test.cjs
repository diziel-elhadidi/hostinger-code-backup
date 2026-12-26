'use strict';
// ============================================================================
// UJ-DEP-28-MOVEGATE — فشل فحص الديبوزيت مايفتحش بوابة التحرك (fail-closed)
//   العيب: لو فحص العربون نفسه وقع، الشرط كان بيتقري «ناقص صفر» والباب يفتح،
//   والمبالغ تطلع أصفار كاذبة. الصح: الشرط يفشل بسببه الظاهر، والمبالغ null مش ٠.
//   التيست: نفس النقلة مرة بفحص سليم (متحصل) ومرة بفحص واقع (error) — والمقارنة بينهم.
//   الأب: 57e00d9d^ · الإصلاح: 57e00d9d
// ============================================================================
const H = require('./_evharness').boot('uj-dep-28');
const CODE = 'UJ-DEP-28-MOVEGATE';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const MG = require('../movegate');
const dep = (d) => {
  const r = MG.readiness({ has_truck: true, has_driver: true, client_ok: 'موافق', accept_state: 'accepted', deposit: d, permits: [] });
  return (r.conditions || r.cond || []).find((c) => c.key === 'deposit') || null;
};

(async () => {
  const good = dep({ mode: 'block', required: 1000, collected: 1000, missing: 0, cur: 'EGP' });
  ok(!!good && good.ok === true, 'العربون متحصل ⇒ الشرط متحقق', good && JSON.stringify(good));

  const short = dep({ mode: 'block', required: 1000, collected: 200, missing: 800, cur: 'EGP' });
  ok(!!short && short.ok === false, 'العربون ناقص ⇒ الشرط مش متحقق', short && JSON.stringify(short));

  const broken = dep({ mode: 'block', error: 'قراءة العربون وقعت', required: null, collected: null, missing: null, cur: 'EGP' });
  ok(!!broken && broken.ok === false, 'فحص العربون وقع ⇒ البوابة مقفولة (fail-closed)', broken && JSON.stringify(broken));
  ok(!!broken && broken.required === null && broken.missing === null, 'المبالغ null مش أصفار كاذبة', broken && JSON.stringify({ r: broken.required, m: broken.missing }));
  ok(!!broken && /وقعت/.test(String(broken.why || broken.note || '')), 'السبب ظاهر في الشرط', broken && (broken.why || broken.note));

  const warn = dep({ mode: 'warn', error: 'قراءة العربون وقعت', cur: 'EGP' });
  ok(!!warn && warn.ok === true, 'وضع warn بيسجل بس مش بيوقف (الوضع هو اللي بيحكم)', warn && JSON.stringify(warn));

  H.done(null, { pass, fail });
})();
