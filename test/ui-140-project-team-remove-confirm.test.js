'use strict';
// test/ui-140-project-team-remove-confirm.test.js — UI-140
// العيب: «شيل من المشروع» في فريق المشروع (بوابة العميل) كان بيشيل الموظف بضغطة واحدة من غير تأكيد.
// المطلوب: تأكيد بيعرض اسم الموظف ودوره قبل الشيل.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf("'/team/' + t.id + '/delete'");
const s = i > 0 ? SRC.lastIndexOf("h('button'", i) : -1;
const block = i > 0 ? SRC.slice(s, SRC.indexOf("'شيل من المشروع'", i) + 20) : '';
ok(i > 0 && block.length > 60, 'زرار الشيل موجود');
ok(/askConfirm\(/.test(block), 'الشيل بيسأل تأكيد');
const iC = block.indexOf('askConfirm'), iA = block.indexOf("'/team/' + t.id + '/delete'");
ok(iC > 0 && iA > iC, 'التأكيد قبل النداء');
ok(/t\.name/.test(block) && /t\.role/.test(block), 'الرسالة بتسمّي الموظف ودوره');
ok(/return;/.test(block), 'إلغاء التأكيد بيخرج من غير شيل');
console.log('\nui-140: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
