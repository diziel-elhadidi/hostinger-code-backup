'use strict';
// P04 · MOVE-GATE — اتساق بوابة الحركة مع حارس الصرف:
//   • النقلة الملغاة: الفحص بيقفلها بسبب واضح (CANCELED) والحارس بيسمح بالحركة (مفيش فلوس مطلوبة على نقلة ملغاة).
//   • النقلة من غير سعر عميل: مقفولة (NO_PRICE) — «مش عارف = مقفول».
const H = require('./_browserharness.js');
const PG = require('../paygate.js');
const { ST } = require('../statuses');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

const compFor = (op) => ({ maps: { ops: new Map([['OP-1', op]]) } });

(async () => {
  const s = await H.start('p04move');
  s.D.setSetting('load_pay_gate_mode', 'block');
  s.D.setSetting('move_pay_gate_mode', 'block');

  const canceled = { code: 'OP-1', status: ST.OP_CANCELED, c_rate: 1000, qty_plan: 1, c_cur: 'EGP' };
  const r1 = PG.check('OP-1', compFor(canceled));
  console.log('  (ملغاة: ' + JSON.stringify({ ok: r1.ok, why: r1.why }) + ')');
  ok(r1.ok === true && r1.why === 'CANCELED', 'الملغاة: الفحص بيقفلها بسبب واضح (CANCELED) مش مبلغ مطلوب', JSON.stringify({ ok: r1.ok, why: r1.why }));

  const noPrice = { code: 'OP-1', status: 'جاري التنفيذ', c_rate: null, qty_plan: null, c_cur: 'EGP' };
  const r2 = PG.check('OP-1', compFor(noPrice));
  console.log('  (بدون سعر: ' + JSON.stringify({ ok: r2.ok, why: r2.why }) + ')');
  ok(r2.ok === false && r2.why === 'NO_PRICE', 'من غير سعر عميل: مقفولة NO_PRICE', JSON.stringify({ ok: r2.ok, why: r2.why }));

  const unknown = PG.check('OP-NOPE', compFor(canceled));
  ok(unknown.why === 'NO_OP', 'نقلة مش موجودة: سبب واضح NO_OP', String(unknown.why));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-move — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
