'use strict';
// RECEIPT-LANG-RULES — الإيصال يطبع بلغة العميل بس، والملغى يطبع بكلمة «ملغى».
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok RECEIPT-LANG-RULES: ' + l); } else { fail++; console.log('x RECEIPT-LANG-RULES: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const files = ['paymentreceipts.js', 'depositreceipts.js', 'creditnotes.js'];
const src = files.map((f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return ''; } }).join('\n');
ok('فيه وحدة إيصالات', src.length > 0);
ok('الإيصال فيه طباعة بلغة العميل (ar/en)', /lang|language|\bar\b[\s\S]{0,40}\ben\b/i.test(src) && /عربي|english|lang/i.test(src), 'مفيش أي تعامل مع لغة العميل في وحدات الإيصالات');
ok('الملغى بيطبع بكلمة «ملغى»', /ملغى/.test(src), 'مفيش كلمة «ملغى» في وحدات الإيصالات');
const ui = (() => { try { return fs.readFileSync(path.join(ROOT, 'public', 'depositreceipts-ui.js'), 'utf8'); } catch (e) { return ''; } })();
ok('شاشة الإيصالات بتعرض «ملغى»', /ملغى/.test(ui), 'شاشة الإيصالات مفيهاش «ملغى»');
ok('شاشة الإيصالات بتتعامل مع اللغة', /lang|i18n|LANG/.test(ui), 'الشاشة مفيهاش لغة');
console.log('g3a-RECEIPT-LANG-RULES: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
