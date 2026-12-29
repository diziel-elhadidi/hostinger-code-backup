'use strict';
// test/scale-integration-1229.test.js — SCALE-INTEGRATION-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: قراءة الميزان الإلكتروني تدخل النظام لوحدها، والمرفوضة بتتقال بسببها مش بتترمي في صمت.
const S = require('../scaleint');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

(function units() {
  ok('كجم معروفة', S.unitCode('كجم') === 'KG' && S.unitCode('kg') === 'KG', S.unitCode('كجم'));
  ok('طن معروفة', S.unitCode('طن') === 'TON' && S.unitCode('ton') === 'TON', S.unitCode('طن'));
  ok('وحدة مجهولة = null (مش بتفترض كجم)', S.unitCode('lb') === null, S.unitCode('lb'));
})();

(function parseKg() {
  const r = S.parseReading({ ticket: 'T-100', gross: 30000, tare: 10000, unit: 'kg', side: 'load', operation: 'op-9' });
  ok('قائم ٣٠٠٠٠ وفارغ ١٠٠٠٠ كجم = ٢٠ طن صافي', r.net_ton === 20 && r.gross_ton === 30 && r.tare_ton === 10, r);
  ok('القراءة مقبولة ومفيش أسباب', r.ok === true && r.reasons.length === 0, r.reasons);
  ok('الجانب مكتوب عربي وإنجليزي', r.side === 'LOAD' && r.side_ar === 'تحميل' && r.side_en === 'Load', { side: r.side, ar: r.side_ar, en: r.side_en });
  ok('كود النقلة بيتوحّد بحروف كبيرة', r.operation === 'OP-9', r.operation);
})();

(function parseTon() {
  const r = S.parseReading({ ticket: 'T-101', gross: 30, tare: 10, unit: 'طن' });
  ok('قائم ٣٠ وفارغ ١٠ طن = ٢٠ طن صافي', r.net_ton === 20, r.net_ton);
  const comma = S.parseReading({ ticket: 'T-102', gross: '30,500', tare: '10,000', unit: 'kg' });
  ok('الأرقام بفواصل بتتقرا صح (٢٠٫٥ طن)', comma.net_ton === 20.5, comma);
})();

(function rejects() {
  const unstable = S.parseReading({ ticket: 'T-1', gross: 30, tare: 10, unit: 'ton', stable: false });
  ok('قراءة مش مستقرة = مرفوضة بسبب UNSTABLE', unstable.ok === false && unstable.reasons[0].code === 'UNSTABLE', unstable.reasons);
  const inverted = S.parseReading({ ticket: 'T-2', gross: 10, tare: 30, unit: 'ton' });
  ok('الفارغ أكبر من القائم = مرفوض', inverted.ok === false && inverted.reasons.some((x) => x.code === 'TARE_OVER_GROSS'), inverted.reasons);
  const badUnit = S.parseReading({ ticket: 'T-3', gross: 30, tare: 10, unit: 'lb' });
  ok('وحدة غلط = مرفوضة', badUnit.ok === false && badUnit.reasons.some((x) => x.code === 'BAD_UNIT'), badUnit.reasons);
  const noTicket = S.parseReading({ gross: 30, tare: 10, unit: 'ton' });
  ok('من غير رقم تذكرة = مرفوض', noTicket.ok === false && noTicket.reasons.some((x) => x.code === 'NO_TICKET'), noTicket.reasons);
  ok('السبب مكتوب عربي وإنجليزي', unstable.reasons[0].ar && unstable.reasons[0].en, unstable.reasons[0]);
})();

(function decisions() {
  const reading = S.parseReading({ ticket: 'T-200', gross: 30000, tare: 10000, unit: 'kg' });
  const dup = S.decide(reading, { existing: ['T-200'] });
  ok('تذكرة مكرّرة = مرفوضة DUPLICATE', dup.accepted === false && dup.code === 'DUPLICATE', dup);

  const dev = S.decide(reading, { expected_tons: 21, tolerance_pct: 1 });
  ok('فرق ٤٫٧٪ عن المتوقع = DEVIATION', dev.accepted === false && dev.code === 'DEVIATION', dev);
  ok('نسبة الفرق محسوبة', dev.deviation_pct > 4.7 && dev.deviation_pct < 4.8, dev.deviation_pct);

  const fine = S.decide(reading, { expected_tons: 20.05, tolerance_pct: 1 });
  ok('فرق ٠٫٢٥٪ جوّه السماح = مقبولة', fine.accepted === true && fine.code === 'OK', fine);

  const rejected = S.decide({ ticket: 'T-201', gross: 5, tare: 10, unit: 'ton' }, {});
  ok('القراءة الغلط بتترفض بسببها الأول', rejected.accepted === false && rejected.code === 'TARE_OVER_GROSS', rejected);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('SCALE-INTEGRATION-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
