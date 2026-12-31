'use strict';
// test/UI-268.test.js — بند UI-268: حذف الإشعار بضغطة من غير تأكيد (مسح الكل بس هو اللي كان بيأكد).
// قبل: زرار «حذف» جوه صف الإشعار كان بينادي notify/delete على طول.
// بعد: بيسأل askConfirm الأول، ولو رجع يبقى مفيش حذف. «مسح الكل» زي ما هو بيأكد.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = S.indexOf('ntf-del');
ok(i > 0, 'UI-268: زرار حذف الإشعار موجود');
const line = S.slice(S.lastIndexOf('\n', i) + 1, S.indexOf('\n', i));
ok(/askConfirm\(/.test(line), 'UI-268: زرار الحذف بيسأل قبل الحذف');
ok(/if \(!await askConfirm\([^)]*\)\) return;/.test(line), 'UI-268: لو المستخدم رجع، الحذف مابيتمّش');
ok(line.indexOf('askConfirm') < line.indexOf('notify/delete'), 'UI-268: السؤال قبل النداء للسيرفر');
ok(/askConfirm\('حذف الإشعار ده؟'\)/.test(line), 'UI-268: نص السؤال واضح');
const clearI = S.indexOf('ntf-clear');
const clearLine = S.slice(S.lastIndexOf('\n', clearI) + 1, S.indexOf('\n', clearI));
ok(/askConfirm\(/.test(clearLine), 'UI-268: «مسح الكل» لسه بيأكد (ماترجعش)');

// مفيش أي حذف إشعار تاني في الملف من غير تأكيد
const rawDel = (S.match(/notify\/delete/g) || []).length;
const guarded = (S.match(/askConfirm\([^)]*\)\)\s*return;?\s*try\s*\{\s*await api\('notify\/delete'/g) || []).length;
ok(rawDel >= 2, 'UI-268: عدد نداءات notify/delete', String(rawDel));
ok(guarded >= 1, 'UI-268: نداء الحذف الفردي محمي بتأكيد', String(guarded));

console.log((fail ? 'FAIL' : 'OK') + ' UI-268 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
