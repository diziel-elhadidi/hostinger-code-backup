'use strict';
// بند ١٢١: شريط «الخطوة الجاية» على التلات مراحل — الموافقات · العمليات · الخطة.
// الفحص بيثبت إن الشريط بيتبني من بيانات الشاشة، وبيتحط **بعد** بناء الصفحة (مش قبله فيتمسح).
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

ok('one shared next-step component', (src.match(/function dzNextStepBar\(/g) || []).length === 1);
ok('component renders a labelled bar with an optional action', /الخطوة الجاية:/.test(src) && /spec\.cta \? h\('button'/.test(src));

// ١) الموافقات
const apprIdx = src.indexOf('_nextAppr');
ok('approvals: bar computed', apprIdx > 0);
ok('approvals: bar is first in the render call', /main\.replaceChildren\(roBlock, _nextAppr, h\('div', \{ class: 'head' \}, h\('h2', \{\}, 'الموافقات'\)/.test(src));
ok('approvals: built from the already-loaded records (no extra call)', /const _pend = \(records \|\| \[\]\)\.filter/.test(src));

// ٢) العمليات
const boardPos = src.indexOf("await pageBoard(main, 'operations')");
const opsPrepend = src.indexOf('if (_bar) main.prepend(_bar)');
ok('operations: bar is prepended after the board renders', boardPos > 0 && opsPrepend > boardPos);
ok('operations: rules go truck → driver → BOL', /_noTruck\.length \?/.test(src) && /_noDriver\.length \?/.test(src) && /_noBol\.length \?/.test(src));

// ٣) الخطة
const planCalc = src.indexOf('_planBar = _noOwner.length');
const planBuild = src.indexOf('await pageDevPlan(main, d)');
const planPrepend = src.indexOf('if (_planBar) main.prepend(_planBar)');
ok('plan: bar computed before the build', planCalc > 0 && planCalc < planBuild);
ok('plan: bar is prepended AFTER pageDevPlan builds the page', planPrepend > planBuild);
ok('plan: never prepended before the build', !/main\.prepend\(_planBar\)[\s\S]{0,80}await pageDevPlan/.test(src));

console.log('\n121: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
