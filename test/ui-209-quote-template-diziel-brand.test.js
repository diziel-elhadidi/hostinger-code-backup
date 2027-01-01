'use strict';
// ============================================================================
// test/ui-209-quote-template-diziel-brand.test.js — UI-209 (١ يناير ٢٠٢٧)
// البند: قالب عرض السعر المطبوع (public/snt-quote.html) كان باسم «SNT / Spider Network
//   Transportation» وبيقول «أسطول متنوّع… من 2010» — عكس الشروط وفوتر الموقع
//   («ديزل ليست ناقلًا ولا تملك الوحدة الناقلة»).
// قبل الإصلاح: ١٤ إشارة SNT + «Spider Network Transportation» + «2010».
//   node test/ui-209-quote-template-diziel-brand.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = fs.readFileSync(path.join(ROOT, 'public', 'snt-quote.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('X ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } else { pass++; console.log('OK ' + l); } };

ok(!/SNT/.test(H), 'مفيش أي «SNT» في القالب');
ok(!/Spider Network/i.test(H), 'مفيش «Spider Network» في القالب');
ok(!/2010/.test(H), 'مفيش «2010» ولا ادعاء أسطول قديم');
ok(/<title>[^<]*ديزل/.test(H), 'عنوان الصفحة باسم ديزل');
ok(/<div class="big">ديزل<\/div>/.test(H), 'لوجو الغلاف باسم ديزل');
ok((H.match(/<div class="mark">ديزل<\/div>/g) || []).length >= 3, 'ترويسة الصفحات ٢-٤ باسم ديزل', (H.match(/<div class="mark">ديزل<\/div>/g) || []).length);
ok(/ديزل، شركة الشبكة العنكبوتية للنقل البري، وسيط نقل/.test(H), 'إخلاء المسؤولية لسه موجود (ديزل وسيط مش ناقل)');
ok(/ليست ناقلًا ولا تملك الوحدة الناقلة/.test(H), 'نص «ديزل ليست ناقلًا» موجود زي ما هو');
ok((H.match(/<section class="page/g) || []).length === 4, 'القالب لسه 4 صفحات', (H.match(/<section class="page/g) || []).length);
ok(/id="q-code"/.test(H) && /id="q-rows"/.test(H) && /id="q-terms"/.test(H), 'العناصر اللي البيانات بتتحقن فيها موجودة');
console.log('\n' + pass + ' OK / ' + fail + ' X');
process.exit(fail ? 1 : 0);
