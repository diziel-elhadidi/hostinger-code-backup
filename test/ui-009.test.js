'use strict';
// test/ui-009.test.js — UI-009
// العيب: «سجّل الإلغاء» في #/payplan كان بيلغي النقلة ويحدد رد العربون بضغطة واحدة من غير تأكيد.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

const i = APP.indexOf("api('payplan/cancel'");
ok(i > 0, 'لقينا نداء الإلغاء');
const handler = APP.slice(Math.max(0, i - 1500), i);
ok(/askConfirm\(/.test(handler), 'قبل الإلغاء فيه askConfirm');
ok(/كود النقلة|' \+ code \+ '|النقلة ' \+ code/.test(handler), 'التأكيد بيذكر كود النقلة');
ok(/by\.value/.test(handler), 'التأكيد بيذكر مين بيلغي');
ok(/رد العربون/.test(handler), 'التأكيد بيذكر رد العربون');
ok(/كاش|رصيد/.test(handler), 'التأكيد بيذكر نوع الرد (كاش أو رصيد)');
ok(/نهائي|مفيش رجوع/.test(handler), 'التأكيد بيقول إن القرار نهائي');
ok(/if \(!okGo\) return;/.test(handler), 'لو رجع، مفيش إلغاء');

console.log('\nui-009: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
