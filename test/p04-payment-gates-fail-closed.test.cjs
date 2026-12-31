'use strict';
// P04 · بوابات الدفع — fail-closed
//   PAYGATE-EXEMPT-LIST: الاستثناء مسؤول مالي + سبب مكتوب، مش نوع عميل.
//   PAYOUTGATE-OPENS-ON-FAILURE · GUARDS-FAIL-CLOSED · PAYPLAN-FAIL-CLOSED · PAYMENT-GATES-13-OF-15-WARN:
//   أي فشل/جهل في الحساب أو الإعداد ⇒ البوابة تقفل، مش تفتح.
const H = require('./_browserharness.js');
const PG = require('../paygate.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04gates');

  // ١) الوضع الافتراضي: block لما مفيش إعداد
  s.D.db.prepare("DELETE FROM settings WHERE k='load_pay_gate_mode'").run();
  ok(PG.mode() === 'block', 'PAYMENT-GATES: غياب الإعداد ⇒ block (مش warn ولا off)', PG.mode());
  s.D.db.prepare("INSERT INTO settings(k,v) VALUES('move_pay_gate_mode','') ON CONFLICT(k) DO UPDATE SET v=''").run();
  ok(PG.moveMode() === 'block', 'بوابة التحرك: قيمة غير صالحة ⇒ block', PG.moveMode());

  // ٢) الحساب وقع ⇒ البوابة تقفل (fail-closed) حتى لو الوضع warn
  s.D.setSetting('load_pay_gate_mode', 'warn');
  const K = require('../compute');
  const realCompute = K.computeAll;
  K.computeAll = () => { throw new Error('compute exploded'); };   // نفس مسار الإنتاج: البوابة بتحسب بنفسها
  let threw = null, r1 = null;
  try { r1 = PG.guard('OP-NOPE', { username: 'x', role: 'operations' }, {}); } catch (e) { threw = e; } finally { K.computeAll = realCompute; }
  console.log('  (حساب واقع: ' + (threw ? 'اتمنع: ' + String(threw.message).slice(0, 80) : JSON.stringify({ ok: r1 && r1.ok, warn: r1 && r1.warn })) + ')');
  ok(!!threw || (r1 && r1.ok === false), 'PAYGATE-FAIL-CLOSED: حساب واقع ⇒ البوابة مقفولة', threw ? 'throw' : JSON.stringify({ ok: r1 && r1.ok }));
  ok(!r1 || r1.warn !== true, 'عطل الحساب مش بيتحول لتحذير بيمشي (حتى في وضع warn)', String(r1 && r1.warn));

  // ٣) الاستثناء محتاج مسؤول مالي + سبب مكتوب — مش نوع عميل ولا دور تشغيلي
  s.D.setSetting('load_pay_gate_mode', 'block');
  // عطل الحساب: مفيش استثناء ولا تحذير بيمشي — لا لدور تشغيلي ولا لمسؤول مالي بسبب قصير
  K.computeAll = () => { throw new Error('compute exploded'); };
  let opThrew = null, bossThrew = null, opUser = null, bossUser = null;
  try { opUser = PG.guard('OP-NOPE', { username: 'ops1', role: 'operations' }, { load_override: 'سبب مكتوب طويل' }); } catch (e) { opThrew = e; }
  try { bossUser = PG.guard('OP-NOPE', { username: 'fin1', role: 'admin', money_boss: true }, { load_override: 'قصير' }); } catch (e) { bossThrew = e; }
  K.computeAll = realCompute;
  ok(!!opThrew || (opUser && opUser.ok === false), 'PAYGATE-EXEMPT-LIST: عطل الحساب + دور تشغيلي + سبب ⇒ مقفولة', opThrew ? 'throw' : JSON.stringify(opUser && { ok: opUser.ok }));
  ok(!!bossThrew || (bossUser && bossUser.override !== true), 'عطل الحساب + مسؤول مالي بسبب قصير ⇒ مفيش استثناء', bossThrew ? 'throw' : JSON.stringify(bossUser && { override: bossUser.override }));

  // ٤) الوضع off صريح بس هو اللي بيفتح
  s.D.setSetting('load_pay_gate_mode', 'off');
  const off = PG.guard('OP-NOPE', { username: 'x' }, {});
  ok(off.ok === true && off.mode === 'off', 'الفتح بس بالوضع off الصريح', JSON.stringify({ ok: off.ok, mode: off.mode }));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-gates — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
