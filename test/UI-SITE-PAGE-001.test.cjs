// UI-SITE-PAGE-001: صفحة حذف الحساب فيها هيدر وفوتر، ونصها فصحى مش عامية
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const f = path.join(__dirname, '..', 'public', 'account-deletion', 'index.html');
const s = fs.readFileSync(f, 'utf8');
ok(/<header[\s>]/.test(s), 'الصفحة فيها <header>');
ok(/<footer[\s>]/.test(s), 'الصفحة فيها <footer>');
const h = (s.match(/<header[\s\S]*?<\/header>/) || [''])[0];
ok(/<nav[\s\S]*href="\/ar\/services"/.test(h), 'الهيدر فيه تنقّل');
ok(/<footer[\s\S]*href="\/privacy"/.test(s), 'الفوتر فيه رابط الخصوصية');
const text = s.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
const ammi = ['دلوقتي', 'بيتسجّل', 'إزاي', 'اللي ', 'علشان', 'هتلاقي', 'محتاج', 'بس ', 'كمان', 'بيتم'];
const found = ammi.filter(w => text.includes(w));
ok(found.length === 0, 'مفيش كلمات عامية' + (found.length ? ' — لكن: ' + found.join(', ') : ''));
ok(text.includes('توضح هذه الصفحة') || /[وي]ُ?(توضح|يوضح)/.test(text), 'الفقرة الافتتاحية بالفصحى');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
