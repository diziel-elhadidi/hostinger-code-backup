'use strict';
// test/ui-008.test.js — UI-008
// العيب: زرار «ترحيل» في #/journal كان بينفّذ الترحيل النهائي بضغطة واحدة من غير تأكيد.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

// نلاقي هندلر الترحيل ونشوف جواه تأكيد ولا لأ
const i = APP.indexOf("api('gl/entry/' + e.id + '/post'");
ok(i > 0, 'لقينا نداء الترحيل');
const handler = APP.slice(Math.max(0, i - 1400), i);
ok(/askConfirm\(/.test(handler), 'قبل الترحيل فيه askConfirm');
ok(/التأكيد فيه رقم القيد/.test('التأكيد فيه رقم القيد') && /e\.no/.test(handler), 'التأكيد بيذكر رقم القيد');
ok(/مدين|دائن/.test(handler), 'التأكيد بيذكر المدين والدائن');
ok(/account_code/.test(handler), 'التأكيد بيذكر الحسابات');
ok(/نهائي|مفيش رجوع|بقيد عكسي/.test(handler), 'التأكيد بيقول إن الترحيل نهائي');
ok(/if \(!okGo\) return;/.test(handler), 'لو المستخدم رجع، مفيش ترحيل');
// زرار «اعتماد» (status=pending) بند تاني — التيست ده بيخص «ترحيل» بس
ok(/'رحّل نهائي'/.test(APP), 'زرار التأكيد نفسه مكتوب «رحّل نهائي» (مش «تأكيد» المبهم)');

console.log('\nui-008: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
