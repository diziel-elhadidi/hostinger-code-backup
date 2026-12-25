'use strict';
// test/ui-162-invite-double-submit.test.js — UI-162
// العيب: زرار «ابعت الدعوة» مابيتقفلش وقت الإرسال، فضغطة تانية بتعمل دعوة تانية.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const hits = [...SRC.matchAll(/\[h\('button', \{ class: 'btn', onclick: go \}, 'ابعت الدعوة'\)\]/g)];
ok(hits.length === 0, 'مفيش زرار دعوة من غير قفل ضد التكرار', hits.length);
ok((SRC.match(/btn\.disabled = true/g) || []).length >= 2, 'الزرار بيتقفل أول الإرسال في الحالتين');
ok((SRC.match(/btn\.disabled = false/g) || []).length >= 2, 'بيرجع يتفتح لو الإرسال فشل');
ok((SRC.match(/const btn = h\('button'/g) || []).length >= 2, 'الزرار معرّف بمتغيّر');
console.log('\nui-162: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
