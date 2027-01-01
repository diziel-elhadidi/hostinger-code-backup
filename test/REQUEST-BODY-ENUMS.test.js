'use strict';
// ============================================================================
// REQUEST-BODY-ENUMS — القيمة اللي بتتبعت للسيرفر لازم تكون من قايمته.
//   العيب: الشاشة كانت بتعرض `lists.payment_methods` (فيها «نقدي») والسيرفر بيتحقق
//   من `lists.pay_methods` (فيها «كاش») ⇒ 400 PAY_METHOD_INVALID والطلب مايتسجلش.
//   التشغيل: node test/REQUEST-BODY-ENUMS.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 160)))); };

// ١) القايمة بتتاخد من نفس المفتاح اللي السيرفر بيتحقق بيه
const m = src.match(/const PAY_METHODS = \(\) => \{[\s\S]*?arr\.indexOf\(x\) === i\); \};/);
t('١) PAY_METHODS موجودة', !!m);
if (m) {
  const mk = new Function('PORTAL', 'PAY_METHOD_ALIAS', 'return (' + m[0].replace(/^const PAY_METHODS = /, '').replace(/;$/, '') + ')');
  const fn = (portal, alias) => mk(portal, alias)();
  const alias = { 'نقدي': 'كاش' };
  // السيرفر بيتحقق من pay_methods — لازم هي اللي تتاخد
  const a = fn({ home: { lists: { pay_methods: ['كاش', 'تحويل بنكي'], payment_methods: ['نقدي', 'تحويل بنكي', 'شيك'] } } }, alias);
  t('٢) بتاخد pay_methods (قايمة السيرفر) مش payment_methods', a.length === 2 && a[0] === 'كاش', JSON.stringify(a));
  const b = fn({ home: { lists: { payment_methods: ['نقدي', 'شيك'] } } }, alias);
  t('٣) لو مفيش pay_methods: بترجع للتانية وبتحوّل «نقدي»⇒«كاش»', b[0] === 'كاش', JSON.stringify(b));
  const c = fn({ home: {} }, alias);
  t('٤) مفيش قوايم ⇒ فاضية (مش قيم مخترعة)', Array.isArray(c) && c.length === 0, JSON.stringify(c));
}
// ٥) الـbody بيبعت القيمة المقبولة
t('٥) الـbody بيحوّل القيمة قبل الإرسال', /b\.pay_method = PAY_METHOD_ALIAS\[_pm\] \|\| _pm/.test(src));
// ٦) مفيش قايمة دفع تانية بتتبعت للسيرفر
t('٦) PAYPLAN_METHODS مش بتتبعت في طلب البوابة', !/b\.pay_method = .*PAYPLAN_METHODS/.test(src));

console.log('\nREQUEST-BODY-ENUMS: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
