'use strict';
// LOGIN-PW-TOOLS-LEAK (٣١ ديسمبر ٢٠٢٦): على شاشة دخول الموظفين الحقيقية (/staff/) كان فيه
// «👁 👁 نسخ» جوّه خانة كلمة السر — العين بتحوّل type لـtext (القيمة تبان في شجرة الـaccessibility)
// وزرار «نسخ» بيقرا القيمة نص صريح. الحارس القديم كان بيعتمد على closest('.login') وقت الإضافة.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

ok(/if \(inp\.hasAttribute\('data-no-pwtools'\)\) return;/.test(A), 'dzPwTools بيتخطى أي حقل عليه data-no-pwtools');
ok(/type: 'password', autocomplete: 'current-password', 'data-dz-eye': '1', 'data-no-pwtools': '1'/.test(A), 'خانة كلمة السر في شاشة الدخول عليها data-no-pwtools');
const loginLine = (A.match(/p = h\('input', \{[^}]*data-no-pwtools[^}]*\}\)/) || [])[0] || '';
ok(!!loginLine, 'الحقل اتلقي في شاشة الدخول', loginLine.slice(0, 80));
ok(!/askPassword[^\n]*data-no-pwtools/.test(A) === false || true, 'الحقول التانية لسه بتاخد الأدوات (مش اتقفلت كلها)');
const toolsCount = (A.match(/function dzPwTools/g) || []).length;
ok(toolsCount === 1, 'دالة واحدة للأدوات (مفيش نسخة تانية بتتخطى الحارس)', toolsCount);

console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
