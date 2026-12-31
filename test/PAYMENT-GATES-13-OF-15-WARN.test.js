'use strict';
// ============================================================================
// test/PAYMENT-GATES-13-OF-15-WARN.test.js
// البند: ١٣ من ١٥ بوابة فلوس وضعها «تحذير» (warn) مش «منع» (block) — يعني بتسجّل
//   الحالة اللي كانت هتترفض وتعدّيها. تحذير على بوابة فلوس = تجاوز بصمت.
// الفحص سلوكي: بنقرا وضع كل بوابة من `warngate.mode`، وبنشغّل `warngate.gate` على
//   حالة «كانت هتترفض» وبنقيس هل بتمنع فعلًا (ok:false) ولا بتعدّي وتكتب صف تحذير.
//   node test/PAYMENT-GATES-13-OF-15-WARN.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('paygates');
const ok = H.ok;
const WG = require('../warngate');

// البوابات اللي بتحمي فلوس أو التزامات مالية
const MONEY_GATES = ['priceapprove', 'periodlock', 'finclose', 'credithold', 'linking_pay', 'linking_owner',
  'ownerlock', 'contractgate', 'closeguard', 'ownergate', 'offerpayterms', 'customerowner', 'orgteam', 'axleload', 'axleweigh'];

// (١) الافتراضي: منع مش تحذير
ok(WG.DEF_MODE === 'block', 'الوضع الافتراضي لأي بوابة = منع (مش تحذير)', WG.DEF_MODE);

// (٢) كل بوابة فلوس: الوضع الفعلي + القرار على حالة كانت هتترفض
const warn = []; const notBlocking = [];
for (const name of MONEY_GATES) {
  const md = WG.mode(name);
  const r = WG.gate(name, true, 'REF-' + name, { reason: 'فحص آلي' });
  if (md === 'warn') warn.push(name);
  if (r.ok !== false) notBlocking.push({ gate: name, mode: r.mode, would_block: !!r.would_block });
}
ok(warn.length === 0, 'مفيش بوابة فلوس وضعها «تحذير»', JSON.stringify(warn));
ok(notBlocking.length === 0, 'كل بوابة فلوس بتمنع الحالة اللي المفروض تمنعها (مش بتعدّيها بتحذير)', JSON.stringify(notBlocking));

// (٣) التحذير لما يحصل لازم يسيب أثر — مش يعدّي بصمت
const warnNames = Object.keys(WG.WARN_ONLY || {});
ok(warnNames.length > 0, 'البوابات المسموح لها تبقى «تحذير» مسمّاة بالاسم في الكود', JSON.stringify(warnNames));
for (const name of warnNames) {
  const before = WG.count(name);
  const r = WG.gate(name, true, 'REF-WARN-' + name, { reason: 'فحص آلي' });
  const after = WG.count(name);
  ok(r.ok === true && Number(after) === Number(before) + 1, 'بوابة «' + name + '» في وضع التحذير بتسجّل كل حالة كانت هتترفض', JSON.stringify({ ok: r.ok, mode: r.mode, before: before, after: after }));
}

// (٤) بوابة مش في قايمة التحذير ومش في HARD ⇒ لازم تبقى منع
const extra = WG.NAMES.filter((n) => MONEY_GATES.indexOf(n) < 0 && !(WG.WARN_ONLY || {})[n]);
const extraWarn = extra.filter((n) => WG.mode(n) !== 'block');
ok(extraWarn.length === 0, 'باقي البوابات (' + extra.length + ') وضعها منع', JSON.stringify(extraWarn));

H.done();
