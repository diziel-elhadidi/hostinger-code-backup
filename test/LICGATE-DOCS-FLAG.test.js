'use strict';
// ============================================================================
// LICGATE-DOCS-FLAG — الفرق بين بوابتين في licgate.check()
//
// الحقيقة المرصودة (١ يناير ٢٠٢٧): البوابة **موصولة** — `licgate.assert` بيتنادى في
// server.js:1118 وقت تفعيل النقلة، و`check()` بتغطي: رخصة السواق · رخصة العربية
// وتاريخ تأمينها · رخصة النقل البري للناقل — دول كلهم شغالين دايمًا.
// الجزء الرابع — **مستندات** الرخصة/التأمين/وش السواق — بيتنادى بس من `docsIssues()`
// اللي بترجع فاضي لو `docsgate.enforce()` مش مقفول… والافتراضي في meta.js:214 هو
// `docs_gate_enforce: false`.
//
// يعني: عربية رخصتها وتأمينها **ساريين بالتاريخ** ومستند التأمين **مش معتمد**:
//   • المفتاح مقفول ⇒ بتعدّي.
//   • المفتاح مفتوح ⇒ بتتقفل بسبب مستند التأمين.
// التيست ده بيثبت الفرق ده على الكود الحقيقي — مش بيحكم أي وضع صح.
// ============================================================================
const H = require('./_evharness').boot('licgatedocs');

(async () => {
  const D = H.D;
  const LG = require('../licgate');
  const future = new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10);
  const code = 'TR-LICGATE-1';
  H.ins('trucks', { code, head_plate: 'أ ب ج 123', head_exp: future, insurance_exp: future, status: 'متاحة' });

  // (١) المفتاح مقفول: التاريخين ساريين، مستند التأمين مش موجود ⇒ بتعدّي
  D.setSetting('docs_gate_enforce', false);
  const off = LG.check({ truck: code });
  H.ok('LICGATE-DOCS-FLAG · المفتاح مقفول: عربية سارية ومستندها ناقص بتعدّي', off.ok === true, JSON.stringify(off.issues));

  // (٢) نفس العربية بالظبط، المفتاح مفتوح ⇒ بتتقفل بسبب مستند التأمين
  D.setSetting('docs_gate_enforce', true);
  const on = LG.check({ truck: code });
  const ins = (on.issues || []).find((x) => x.field === 'doc_insurance');
  H.ok('LICGATE-DOCS-FLAG · المفتاح مفتوح: نفس العربية بتتقفل', on.ok === false, JSON.stringify(on.issues));
  H.ok('LICGATE-DOCS-FLAG · سبب القفل هو مستند التأمين بالاسم', !!ins && /مستند التأمين/.test(String(ins.msg)), JSON.stringify(on.issues));

  // (٣) و`assert` بيرمي فعلًا بالمفتاح مفتوح — مش بيرجع بهدوء
  let threw = null;
  try { LG.assert({ truck: code }); } catch (e) { threw = e; }
  H.ok('LICGATE-DOCS-FLAG · assert بيرمي ٤٠٣ بالمفتاح مفتوح', !!threw && threw.status === 403 && threw.code === 'DOCS_GATE_BLOCKED', threw ? threw.status + ' · ' + threw.code : 'مفيش رمي');

  // (٤) والجزء اللي **دايمًا** شغال: رخصة منتهية بالتاريخ ⇒ بتتقفل حتى والمفتاح مقفول
  D.setSetting('docs_gate_enforce', false);
  const past = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
  H.ins('trucks', { code: 'TR-LICGATE-2', head_plate: 'د ه و 456', head_exp: past, insurance_exp: past, status: 'متاحة' });
  const exp = LG.check({ truck: 'TR-LICGATE-2' });
  H.ok('LICGATE-DOCS-FLAG · رخصة منتهية بتتقفل والمفتاح مقفول', exp.ok === false && (exp.issues || []).some((x) => /منتهٍ/.test(String(x.msg))), JSON.stringify(exp.issues));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
