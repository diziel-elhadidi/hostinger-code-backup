'use strict';
// WEIGHT-UNIT-AWARE: التحقق من الوزن يقرا الحقل الظاهر حسب الوحدة (tons للطن · weightIn لغيره).
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 160)))); };

const m = src.match(/const _qty = (.+?);\n/);
t('١) فيه حساب واحد للكمية حسب الوحدة', !!m);
if (m) {
  const f = new Function('_isTon', 'domV', 'tons', 'weightIn', 'return (' + m[1] + ');');
  const dv = (nm, el) => String((el && el.value) || '');
  t('٢) طن + ٢٠ ⇒ ٢٠', f(true, dv, { value: '20' }, { value: '1500' }) === 20);
  t('٣) كيلو + ١٥٠٠ ⇒ ١٥٠٠ (مش صفر)', f(false, dv, { value: '' }, { value: '1500' }) === 1500);
  t('٤) كيلو + فاضي ⇒ ٠', f(false, dv, { value: '' }, { value: '' }) === 0);
  t('٥) كيلو والحقل الفاضي بس tons مليان ⇒ بياخد tons كاحتياط', f(false, dv, { value: '5' }, { value: '' }) === 5);
}
// مسار السعر والـbody: wizWeightTons — كيلو ⇒ طن
const mw = src.match(/const wizWeightTons = \(\) => \{[\s\S]*?return isKg \? Math\.round\(\(n \/ 1000\) \* 1000\) \/ 1000 : n;\n  \};/);
t('٦أ) دالة الوزن الموحّدة موجودة (مسار السعر)', !!mw);
if (mw) {
  // KG-PRICE-BODY: الدالة بقت بتقرا بـ_pickVal (قراءة آخر حقل فيه قيمة) — لازم تبقى في نطاق التشغيل
  const f2 = new Function('unitSel', 'domV', 'tons', 'weightIn', '_pickVal', 'wizModel', 'document', 'return (' + mw[0].replace(/^const wizWeightTons = /, '').replace(/;$/, '') + ')');
  const dv = (nm, el) => String((el && el.value) || '');
  const pk = (el) => String((el && el.value) || '');
  t('٦ب) طن ٢٠ ⇒ ٢٠', f2({ value: 'طن' }, dv, { value: '20' }, { value: '' }, pk, {}, undefined)() === 20);
  t('٦ج) كيلو ١٥٠٠ ⇒ ١.٥ طن', f2({ value: 'كيلو' }, dv, { value: '' }, { value: '1500' }, pk, {}, undefined)() === 1.5);
  t('٦د) كيلو فاضي ⇒ ٠ (مش NaN)', f2({ value: 'كيلو' }, dv, { value: '' }, { value: '' }, pk, {}, undefined)() === 0);
}
t('٦هـ) مسار السعر بيستخدمها مش tons.value', /tv = wizWeightTons\(\);/.test(src));
t('٦و) الـbody بيستخدمها', /tons: wizWeightTons\(\), trucks_needed: trucksFor\(wizWeightTons\(\)/.test(src));
t('٦) الرسالة بتسمّي الوحدة لما مش طن', /miss\.push\(_isTon \? 'الكمية المطلوبة' : trf\('الكمية المطلوبة \(\{u\}\)', \{ u: _uNow \}\)\)/.test(src));
t('٧) مفيش قراءة خام لـtons.value في التحقق', !/if \(!\(\+tons\.value > 0\)\) miss\.push/.test(src));

console.log('\nWEIGHT-UNIT-AWARE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
