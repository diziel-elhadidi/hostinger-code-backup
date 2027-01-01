'use strict';
// ============================================================================
// test/CALC-BASIS-LABEL-UNIT.test.js — ١ يناير ٢٠٢٧
//   عيب: «By weight (ton)» مكتوبة والوحدة الفعلية على الطلب Kilogram. التسمية كانت نص ثابت
//   («بالوزن (طن)») مهما كانت الوحدة، وفي المراجعة الليبل كان بياخد نص طريقة الحساب كأنه وحدة
//   («الوزن (بالوزن (طن))»). القاعدة: التسمية بتاخد الوحدة من الموديل.
//   الكود الحقيقي بيتنفّذ: calcBasisLabel من app.js + reviewNodes في vm + تعبير صفحة الطلب نفسه.
//   التشغيل: node test/CALC-BASIS-LABEL-UNIT.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const H = require('./_reviewharness');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };

// الدالة الحقيقية من app.js
const label = vm.runInNewContext(H.calcBasisSrc() + '\ncalcBasisLabel', {});
t('١) calcBasisLabel موجودة في app.js', typeof label === 'function');

// ٢) الوحدة كيلو ⇒ التسمية كيلو (مش طن)
t('٢) «بالوزن (طن)» + وحدة Kilogram ⇒ «بالوزن (كيلو)»', label('بالوزن (طن)', 'Kilogram') === 'بالوزن (كيلو)', label('بالوزن (طن)', 'Kilogram'));
t('٣) «بالوزن (طن)» + وحدة كيلو ⇒ «بالوزن (كيلو)»', label('بالوزن (طن)', 'كيلو') === 'بالوزن (كيلو)', label('بالوزن (طن)', 'كيلو'));
t('٤) «بالوزن (طن)» + وحدة KG ⇒ «بالوزن (كيلو)»', label('بالوزن (طن)', 'KG') === 'بالوزن (كيلو)', label('بالوزن (طن)', 'KG'));
// ٥) الوحدة طن ⇒ زي ما هي
t('٥) «بالوزن (طن)» + وحدة طن ⇒ «بالوزن (طن)»', label('بالوزن (طن)', 'طن') === 'بالوزن (طن)', label('بالوزن (طن)', 'طن'));
t('٦) «بالوزن (طن)» + وحدة Ton ⇒ «بالوزن (طن)»', label('بالوزن (طن)', 'Ton') === 'بالوزن (طن)', label('بالوزن (طن)', 'Ton'));
// ٧) طريقة حساب مش بالوزن ⇒ مفيش تغيير
t('٧) «بالعدد» + Kilogram ⇒ «بالعدد»', label('بالعدد', 'Kilogram') === 'بالعدد', label('بالعدد', 'Kilogram'));
t('٨) وحدة مش معروفة ⇒ النص زي ما هو', label('بالوزن (طن)', '') === 'بالوزن (طن)', label('بالوزن (طن)', ''));

// ٩) المراجعة: الوحدة كيلو ⇒ الليبل كيلو (ومش نص طريقة الحساب)
const KG = H.run({ unit: 'Kilogram', weightIn: '1500', tons: '' });
const kgW = KG.rows.filter((r) => r[0].indexOf('الوزن') === 0)[0] || ['', ''];
t('٩) المراجعة: سطر الوزن بيقول كيلو', kgW[0] === 'الوزن (كيلو)', kgW);
t('١٠) المراجعة: مفيش «الوزن (بالوزن (طن))»', KG.rows.every((r) => r[0].indexOf('(بالوزن') < 0), KG.rows.map((r) => r[0]));
const TON = H.run({ unit: 'بالوزن (طن)', tons: '30', weightIn: '' });
const tonW = TON.rows.filter((r) => r[0].indexOf('الوزن') === 0)[0] || ['', ''];
t('١١) المراجعة: الوحدة طن ⇒ «الوزن (طن)»', tonW[0] === 'الوزن (طن)', tonW);

// ١٢) صفحة الطلب: نفس التعبير المنشور بيتنفّذ على رد السيرفر (calc_terms + unit=Kilogram)
const SRC = H.src();
const at = SRC.indexOf("row('وحدة الحساب', req.calc ? calcBasisLabel(");
t('١٢) صفحة الطلب بتمر على calcBasisLabel', at > 0);
let expr = '';
if (at > 0) {
  const st = SRC.indexOf('calcBasisLabel(', at);
  let d = 0, j = st + 'calcBasisLabel'.length;
  for (; j < SRC.length; j++) { const ch = SRC[j]; if (ch === '(') d++; else if (ch === ')') { d--; if (!d) { j++; break; } } }
  expr = SRC.slice(st, j);
}
t('١٣) تعبير صفحة الطلب اتقرأ', expr.length > 20, expr);
let pageKg = null, pageTon = null;
if (expr) {
  pageKg = vm.runInNewContext(expr, { calcBasisLabel: label, req: { calc: { terms: 'بالوزن (طن)', unit: 'Kilogram' } } });
  pageTon = vm.runInNewContext(expr, { calcBasisLabel: label, req: { calc: { terms: 'بالوزن (طن)', unit: 'طن' } } });
}
t('١٤) صفحة الطلب: الوحدة كيلو ⇒ «بالوزن (كيلو)»', pageKg === 'بالوزن (كيلو)', pageKg);
t('١٥) صفحة الطلب: الوحدة طن ⇒ «بالوزن (طن)»', pageTon === 'بالوزن (طن)', pageTon);

console.log('\nCALC-BASIS-LABEL-UNIT: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
