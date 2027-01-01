'use strict';
// ============================================================================
// test/KG-PRICE-FETCH-FIRES.test.js — ١ يناير ٢٠٢٧
//   «Update the price» بالكيلو كان **مابيبعتش أي طلب شبكة** (هوك على fetch أثبت صفر طلبات).
//   الشرط المحلي («الحمولة اتكتبت؟») كان بيقرا حقل الطن ⇒ بوّابة بتقفل قبل السيرفر.
//   الحارس بيقيس الطلب بيتبعت، مش السعر بيظهر.
//   التشغيل: node test/KG-PRICE-FETCH-FIRES.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 220) : ''))); };

// ١) الشرط المحلي مش بوّابة على الوزن
const hStart = src.indexOf('const loadHint = async () => {');
const hBody = hStart >= 0 ? src.slice(hStart, src.indexOf('const priceBox = h(', hStart) + 1 || hStart + 8000) : '';
t('١) loadHint موجودة', !!hBody);
const guardLine = (hBody.match(/if \(!f0 \|\| !t0[^)]*\)/) || [''])[0];
t('٢) الشرط المحلي مابيمنعش الطلب بسبب الوزن', !!guardLine && !/tv > 0/.test(guardLine), guardLine);
t('٣) الطلب بيتبعت دايمًا بعد الأماكن', /const q = await api\('pricing\/quote'/.test(hBody));
t('٤) رسالة السيرفر بتتعرض زي ما هي', /تعذر جلب السعر الاسترشادي/.test(hBody) && /e && e\.message/.test(hBody));

// ٢) الوحدة مفهومة عربي وإنجليزي
const m = src.match(/const wizWeightTons = \(\) => \{[\s\S]*?return isKg \? Math\.round\(\(n \/ 1000\) \* 1000\) \/ 1000 : n;\n  \};/);
t('٥) دالة الوزن موجودة', !!m);
if (m) {
  // KG-PRICE-BODY: الدالة بقت بتقرا بـ_pickVal (آخر حقل فيه قيمة) — لازم تبقى في نطاق التشغيل
  const f = new Function('unitSel', 'domV', 'tons', 'weightIn', '_pickVal', 'wizModel', 'document', 'return (' + m[0].replace(/^const wizWeightTons = /, '').replace(/;$/, '') + ')');
  const dv = (nm, el) => String((el && el.value) || '');
  const pk = (el) => String((el && el.value) || '');
  const run = (unit, wv, tv2) => f({ value: unit }, dv, { value: tv2 || '' }, { value: wv || '' }, pk, {}, undefined)();
  t('٦) Kilogram · 1500 ⇒ ١.٥ طن', run('Kilogram', '1500') === 1.5, String(run('Kilogram', '1500')));
  t('٧) كيلو · 1500 ⇒ ١.٥ طن', run('كيلو', '1500') === 1.5, String(run('كيلو', '1500')));
  t('٨) Ton · 20 ⇒ ٢٠', run('Ton', '', '20') === 20, String(run('Ton', '', '20')));
  t('٩) طن · 20 ⇒ ٢٠', run('طن', '', '20') === 20, String(run('طن', '', '20')));
  t('١٠) كيلو فاضي ⇒ ٠', run('Kilogram', '') === 0);
}

console.log('\nKG-PRICE-FETCH-FIRES: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
