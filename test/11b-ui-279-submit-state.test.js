'use strict';
// test/11b-ui-279-submit-state.test.js — UI-279 (دفعة ١١-ب)
// العيب: زرار الحفظ في الفورم كان بيتقفل أثناء الإرسال بس شكله ما بيتغيّرش — المستخدم مش عارف إن الطلب بيتبعت.
// الإصلاح: الزرار بيقول «بيتحفظ…» وبيتعلم aria-busy أثناء الإرسال، وبيرجع لاسمه بعدها.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf("if (canEdit) acts.push(h('button', { class: 'btn', onclick: (ev) => { const b = ev && ev.currentTarget;");
const line = i > 0 ? SRC.slice(i, SRC.indexOf('\n', i)) : '';
ok(i > 0, 'زرار الحفظ موجود');
ok(/b\.textContent = 'بيتحفظ…'/.test(line), 'الزرار بيقول «بيتحفظ…» أثناء الإرسال');
ok(/setAttribute\('aria-busy', 'true'\)/.test(line), 'الزرار بيتعلم aria-busy');
ok(/removeAttribute\('aria-busy'\)/.test(line), 'aria-busy بيتشال بعد الإرسال');
ok(/b\.textContent = lbl0/.test(line), 'نص الزرار بيرجع زي ما كان');
ok(/if \(b && b\.disabled\) return/.test(line), 'الحماية من الضغط المكرر لسه موجودة');
ok(/Promise\.resolve\(save\(\)\)\.finally\(/.test(line), 'الاسترجاع بيحصل في finally (حتى لو الحفظ فشل)');

console.log('\n11b-ui-279: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
