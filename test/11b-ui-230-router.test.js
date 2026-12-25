'use strict';
// test/11b-ui-230-router.test.js — UI-230 (دفعة ١١-ب)
// العيب: route() بيعيد بناء الهيكل كله مع كل تنقل، فمكان التمرير في القايمة بيرجع، والقايمة المفتوحة بتتقفل،
// والشاشة القديمة بتفضل ظاهرة وقابلة للضغط وقت التحميل.
// الإصلاح: مكان تمرير القايمة بيتحفظ ويرجع، والقسم المفتوح محفوظ في S.navOpen (shell بيرجّعه)،
// والشاشة القديمة تفضل ظاهرة (طلب المستخدم) بس مقفولة على الضغط لحد ما الجديد يرسم.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iA = SRC.indexOf('async function route() {\n  closeOverlay();');
const body = SRC.slice(iA, iA + 4000);
ok(iA > 0, 'route() موجودة');
ok(body.indexOf('const _navScroll') > 0 && body.indexOf("document.querySelector('.side')") > 0, 'مكان تمرير القايمة بيتقرا قبل shell()');
const iSave = body.indexOf('const _navScroll'), iShell = body.indexOf('shell();', iSave), iRestore = body.indexOf('el.scrollTop = _navScroll');
ok(iSave > 0 && iShell > iSave && iRestore > iShell, 'التمرير بيرجع بعد shell()');
ok(/if \(S\.navCur !== curKey\) \{ S\.navCur = curKey; if \(curG\) S\.navOpen = curG; \}/.test(SRC), 'القسم المفتوح محفوظ في الحالة (مش بيتقفل مع كل تنقل)');

const iL = SRC.indexOf('function dzLoadFrame(main, k) {');
const load = SRC.slice(iL, SRC.indexOf('\n}', iL));
ok(iL > 0, 'dzLoadFrame موجودة');
ok(/main\.style\.pointerEvents = 'none'/.test(load), 'الشاشة القديمة مقفولة على الضغط وقت التحميل');
ok(/main\.setAttribute\('aria-busy', 'true'\)/.test(load), 'aria-busy بيتحط وقت التحميل');
ok(/const _unbusy = \(\) => \{ try \{ main\.style\.pointerEvents = ''/.test(load), 'القفل بيتشال بعد الرسم');
ok(/بيتحمّل… \(الصفحة اللي فاتت لسه ظاهرة\)/.test(load), 'الشاشة القديمة لسه ظاهرة (سلوك ١٩ ديسمبر محفوظ)');

console.log('\n11b-ui-230: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
