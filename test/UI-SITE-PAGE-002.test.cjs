// UI-SITE-PAGE-002: صفحة الخصوصية فيها هيدر (زي الفوتر)
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const f = path.join(__dirname, '..', 'public', 'privacy', 'index.html');
const s = fs.readFileSync(f, 'utf8');
ok(/<header[\s>]/.test(s), 'الصفحة فيها عنصر <header>');
ok(/<footer[\s>]/.test(s), 'الصفحة فيها <footer> (ما اتشالش)');
const h = (s.match(/<header[\s\S]*?<\/header>/) || [''])[0];
ok(/<nav[\s\S]*href="\/ar\/services"/.test(h), 'الهيدر فيه تنقّل لصفحة الخدمات');
ok(/href="\/ar"/.test(h), 'الهيدر فيه رابط الرئيسية');
ok(/href="\/en\/privacy"/.test(h), 'رابط الإنجليزية لسه موجود');
ok(!/<div class="top">/.test(s), 'البار القديم اللي كان div اتلغى');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
