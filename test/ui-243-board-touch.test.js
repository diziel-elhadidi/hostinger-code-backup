'use strict';
// test/ui-243-board-touch.test.js — UI-243
// العيب: لوحة الكانبان ٦ أعمدة × minmax(190px) = أكتر من ١١٠٠px، والسحب والإفلات HTML5 مش شغال باللمس،
// والبديل الوحيد «نقل إلى…» جوه سكرول أفقي طويل.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) الأعمدة أضيق
ok(SRC.indexOf("minmax(190px,1fr)") === -1, 'الأعمدة مش ١٩٠px × ٦ (أكتر من ١١٠٠px)');
ok(/minmax\(150px,1fr\)\);overflow-x:auto/.test(SRC), 'الأعمدة ١٥٠px مع سكرول أفقي محسوس');
ok(/scroll-snap-type:x proximity/.test(SRC), 'السكرول بيلقط على بداية العمود');
ok(/'scroll-snap-align:start;min-width:150px'/.test(SRC), 'كل عمود بيقف عند بدايته في السكرول');
ok(/-webkit-overflow-scrolling:touch/.test(SRC), 'سكرول الموبايل ناعم');

// ٢) بديل للسحب باللمس: تعلّم الكارت + شريط نقل فوق اللوحة
ok(/let tapCard = null;/.test(SRC), 'فيه كارت متعلَّم باللمس');
ok(/onclick: can \? \(e\) => \{ if \(e && e\.target && e\.target\.closest && e\.target\.closest\('select,a'\)\) return; tapCard = o;/.test(SRC), 'ضغطة على الكارت بتعلّمه (ومش بتتعارض مع اللينكات/الاختيار جواه)');
ok(/const moveBar = \(\) => h\('div', \{ class: 'opb-move'/.test(SRC), 'شريط نقل الكارت موجود');
ok(/ui\.view === 'board' && can \? moveBar\(\) : null/.test(SRC), 'الشريط بيظهر في وضع الكانبان بس');
ok(/onchange: \(e\) => \{ const v = e\.target\.value; e\.target\.value = ''; if \(!v \|\| !tapCard\) return; const o = tapCard; tapCard = null; move\(o, v\); \}/.test(SRC), 'النقل من الشريط بيمشي على نفس دالة move والصلاحيات');
ok(/إلغاء التعلّم/.test(SRC), 'فيه إلغاء للتعلّم');

// ٣) مفيش حاجة اتشالت: السحب بالماوس والـ«نقل إلى…» جوه الكارت زي ما هم
ok(/ondragstart:/.test(SRC) && /ondragover:/.test(SRC) && /ondrop:/.test(SRC), 'السحب والإفلات بالماوس لسه موجود');
ok(/class: 'opb-mv', title: 'نقل إلى حالة'/.test(SRC), '«نقل إلى…» جوه الكارت لسه موجود');

console.log('\nui-243: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
