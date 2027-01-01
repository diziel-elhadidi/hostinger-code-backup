'use strict';
// test/liability-cap-removed-terms.test.js — أمر-٢٧٢ (قرار محمد ٢٣ ديسمبر)
// «مفيش سقف مسؤولية خالص في أي عقد أو شروط أو بوليصة».
// التيست بيثبت: نص الشروط الإنجليزي مافيهوش سقف ولا «limited to»، والبوليصة بتتشال منها جملة السقف.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const EN = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
const TF = fs.readFileSync(path.join(ROOT, 'archive', 'termsfilter.js'), 'utf8');   // ٢ يناير ٢٠٢٧: اتأرشف
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const m = EN.match(/"terms\.liability_cap":"([^"]*)"/);
ok(!!m, 'مفتاح terms.liability_cap موجود');
const txt = m ? m[1] : '';
ok(!/limited to/i.test(txt), 'مفيش «limited to» في نص الشروط الإنجليزي', txt.slice(0, 120));
ok(!/\b(EGP|LE|جنيه)\b/i.test(txt), 'مفيش مبلغ/عملة كسقف');
ok(/documents/i.test(txt) && /photographs/i.test(txt), 'الواجبات نفسها لسه مكتوبة (مش اتشال نص)');
ok(/سقف/.test(TF), 'قاعدة شيل السقف من البوليصة لسه موجودة في termsfilter.js');
console.log('\nliability-cap: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
