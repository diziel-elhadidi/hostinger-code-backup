'use strict';
// OPS-WEIGHT-DIFF-SIGN — إشارة فرق الوزن: موجب = نقص في التفريغ (عجز) · سالب = زيادة عند التفريغ.
// وفرق أكبر من نص وزن التحميل (بحد أدنى ٥ طن) = أرقام مش منطقية ⇒ بتوقف الفواتير لحد المراجعة.
const DIR = require('./_drill').mk('weightdiff-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('weightdiff');
const K = require('../compute');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
const mk = (code, load, unload) => H.ins('operations', { code, status: 'جاري التنفيذ', start_date: '2026-12-28', load_weight: load, unload_weight: unload });

try {
  mk('OP-W1', 20, 18);   // نقص ٢ طن
  mk('OP-W2', 20, 22);   // زيادة ٢ طن
  mk('OP-W3', 15, 45);   // ٤٥ تفريغ على ١٥ تحميل — مش منطقي
  mk('OP-W4', 20, null); // لسه ما اوزنش تفريغ
  mk('OP-W5', 10, 16);   // فرق ٦ على حمولة ١٠ = أكبر من النص ⇒ مش منطقي
  mk('OP-W6', 30, 28);   // نقص ٢ على حمولة كبيرة — منطقي
  const m = K.computeAll().maps.ops;

  ok(m.get('OP-W1').weight_diff === 2, '١) نقص التفريغ ⇒ فرق موجب (+٢)', m.get('OP-W1').weight_diff);
  ok(m.get('OP-W1').weight_implausible === false, '٢) نقص ٢ طن منطقي', String(m.get('OP-W1').weight_implausible));
  ok(m.get('OP-W2').weight_diff === -2, '٣) زيادة التفريغ ⇒ فرق سالب (−٢)', m.get('OP-W2').weight_diff);
  ok(m.get('OP-W2').weight_implausible === false, '٤) زيادة ٢ طن منطقية', String(m.get('OP-W2').weight_implausible));
  ok(m.get('OP-W3').weight_diff === -30, '٥) ١٥ تحميل / ٤٥ تفريغ ⇒ −٣٠', m.get('OP-W3').weight_diff);
  ok(m.get('OP-W3').weight_implausible === true, '٦) الفرق الكبير معلّم «مش منطقي» (بيوقف الفاتورة)', String(m.get('OP-W3').weight_implausible));
  ok(m.get('OP-W4').weight_diff === null, '٧) من غير وزن تفريغ ⇒ مفيش فرق (null مش صفر)', String(m.get('OP-W4').weight_diff));
  ok(m.get('OP-W4').weight_implausible === false, '٨) من غير تفريغ ⇒ مش معلّم «مش منطقي»', String(m.get('OP-W4').weight_implausible));
  ok(m.get('OP-W5').weight_diff === -6 && m.get('OP-W5').weight_implausible === true, '٩) ٦ على ١٠ = أكبر من النص ⇒ مش منطقي', JSON.stringify({ d: m.get('OP-W5').weight_diff, i: m.get('OP-W5').weight_implausible }));
  ok(m.get('OP-W6').weight_diff === 2 && m.get('OP-W6').weight_implausible === false, '١٠) نقص ٢ على ٣٠ منطقي', JSON.stringify({ d: m.get('OP-W6').weight_diff, i: m.get('OP-W6').weight_implausible }));
  ok(String(m.get('OP-W3').weight_diff) === '-30' && !/^\+/.test(String(m.get('OP-W3').weight_diff)), '١١) الإشارة بتتخزن كرقم مش نص مزخرف', String(m.get('OP-W3').weight_diff));
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
