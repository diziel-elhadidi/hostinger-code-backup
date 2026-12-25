'use strict';
// test/uj-legal-273-01-sharp.test.js — UJ-LEGAL-273-01
// صندوق المسؤولية في البوليصة: ديزل وسيط مش ناقل · رجوع على الناقل · لا استبعاد لما لا يجيزه القانون · نسخة إنجليزية
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const src = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');

ok('صفة ديزل مكتوبة: وسيط شحن مش ناقل', /وسيط شحن|وسيط نقل بري/.test(src) && /ليست ناقلًا/.test(src));
ok('حق الرجوع على الناقل مذكور', /الرجوع على الناقل/.test(src));
ok('تنازل ديزل عن حقوقها قبل الناقل', /تتنازل له ديزل عن حقوقها/.test(src));
ok('حدود المسؤولية لا تسري على ما لا يجيزه القانون', /ما لا يجيز القانون/.test(src));
ok('في نسخة إنجليزية للصندوق', /not a carrier/.test(src) && /dir="ltr"/.test(src));
ok('النسخة الإنجليزية فيها الرجوع على الناقل', /recourse against the carrier/.test(src));
ok('النسخة الإنجليزية فيها استثناء ما لا يجيزه القانون', /does not permit to be excluded/.test(src));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
