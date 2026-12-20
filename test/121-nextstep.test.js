'use strict';
// بند ١٢١: شريط «الخطوة الجاية» على التلات مراحل — الموافقات · العمليات · الخطة.
// + قرار محمد: فصحى في الواجهة، ومطابقة العدد (١ مفرد · ٢ مثنى · ٣–١٠ جمع · ١١+ مفرد منصوب).
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

ok('one shared next-step component', (src.match(/function dzNextStepBar\(/g) || []).length === 1);
ok('component renders a labelled bar with an optional action', /الخطوة (التالية|القادمة):/.test(src) && /spec\.cta \? h\('button'/.test(src));

// ---- دالة تنسيق العدد: تتفيّذ فعلاً، مش فحص نص ----
const m = src.match(/function dzCount\(n, forms\) \{[\s\S]*?\n\}/);
ok('dzCount is defined', !!m);
let dzCount = null;
if (m) { dzCount = new Function('return (' + m[0] + ')')(); }
const FORMS = { one: 'طلب واحد', two: 'طلبان', few: 'طلبات', many: 'طلبًا' };
if (dzCount) {
  ok('1 → singular', dzCount(1, FORMS) === 'طلب واحد', dzCount(1, FORMS));
  ok('2 → dual', dzCount(2, FORMS) === 'طلبان', dzCount(2, FORMS));
  ok('3 → plural', dzCount(3, FORMS) === '3 طلبات', dzCount(3, FORMS));
  ok('10 → plural', dzCount(10, FORMS) === '10 طلبات', dzCount(10, FORMS));
  ok('11 → accusative singular', dzCount(11, FORMS) === '11 طلبًا', dzCount(11, FORMS));
  ok('100 → accusative singular', dzCount(100, FORMS) === '100 طلبًا', dzCount(100, FORMS));
  const N = { one: 'نقلة واحدة', two: 'نقلتان', few: 'نقلات', many: 'نقلة' };
  ok('نقلة: 2 → نقلتان', dzCount(2, N) === 'نقلتان', dzCount(2, N));
  ok('نقلة: 11 → 11 نقلة', dzCount(11, N) === '11 نقلة', dzCount(11, N));
}

// ---- فصحى: ممنوع العامية في نصوص الشريط ----
const barTexts = src.match(/dzNextStepBar\(\{[^}]*text: `[^`]*`/g) || [];
const joined = barTexts.join('\n');
ok('no "فيه" in bar texts', !/text: `[^`]*فيه/.test(joined));
ok('no "مستني" in bar texts', !/text: `[^`]*مستني/.test(joined));
ok('no "لازم" in bar texts', !/text: `[^`]*لازم/.test(joined));
ok('no "لا يوجد" in bar texts', !/text: `[^`]*مفيش/.test(joined));
ok('uses dzCount for every count in the bar', (src.match(/dzCount\(/g) || []).length >= 6);

// ---- التلات شاشات ----
// الشريط لازم يبقى **أول** عنصر في رندر الموافقات (revBlock/roBlock اللي اتضافوا بعد كده ييجوا بعده)
ok('approvals: bar is first in the render call', /main\.replaceChildren\(_nextAppr,[^;]*h\('div', \{ class: 'head' \}, h\('h2', \{\}, 'الموافقات'\)/.test(src));
const boardPos = src.indexOf("await pageBoard(main, 'operations')"), opsPrepend = src.indexOf('if (_bar) main.prepend(_bar)');
ok('operations: bar prepended after the board renders', boardPos > 0 && opsPrepend > boardPos);
const planCalc = src.indexOf('_planBar = _noOwner.length'), planBuild = src.indexOf('await pageDevPlan(main, d)'), planPrepend = src.indexOf('if (_planBar) main.prepend(_planBar)');
ok('plan: computed before the build', planCalc > 0 && planCalc < planBuild);
ok('plan: prepended after the build', planPrepend > planBuild);
ok('#/plan opens the plan screen directly', /\^#\\\\\/plan/.test(src) || /#\\\/plan\(\\\/\|\$\)/.test(src) || /if \(\/\^#\\\/plan/.test(src));

console.log('\n121: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
