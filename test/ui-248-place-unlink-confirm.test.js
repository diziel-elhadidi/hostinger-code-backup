'use strict';
// test/ui-248-place-unlink-confirm.test.js — UI-248
// العيب: «فك الربط» بين مكان ومقر/فرع كان بضغطة واحدة من غير تأكيد ولا بيقول بيفك إيه عن إيه.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf("unlink: true } });");
ok(i > 0, 'زرار فك الربط موجود');
const s = i > 0 ? SRC.lastIndexOf("h('button'", i) : -1;
const block = i > 0 ? SRC.slice(s, i + 20) : '';
ok(/askConfirm\(/.test(block), 'فك الربط بيسأل تأكيد');
const iC = block.indexOf('askConfirm'), iA = block.indexOf("api('places/'");
ok(iC > 0 && iA > iC, 'التأكيد قبل النداء');
ok(/entity/.test(block) && /code/.test(block), 'الرسالة بتقول بيفك إيه عن إيه');
console.log('\nui-248: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
