'use strict';
// test/wording-fusha.test.cjs — تفصيح النصوص الظاهرة للعميل (٣٢ نص): «تريلا/عربيات» → «شاحنة/شاحنات».
// القاعدة: النص الظاهر يتفصح، **وأسماء الأنواع تفضل زي ما هي** (قيم في قاعدة البيانات وregexes)،
// وقاموس المطابقة يقبل الاسم القديم والجديد مع بعض.
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

// ---- ١) مفيش عامية في النصوص الظاهرة ----
const visible = ['public/intl-book.js', 'public/trucks.html', 'public/quote.html', 'public/app.js', 'server.js'];
const banned = ['نوع التريلا', 'عدد العربيات المطلوبة', 'نوع العربيات', 'معدات تقيلة'];
for (const f of visible) {
  const t = read(f);
  for (const b of banned) ok(!t.includes(b), 'مفيش «' + b + '» في ' + f);
}

// ---- ٢) الفاتورة الضريبية ----
const inv = read('eta-invoice-service.js');
const line = (inv.split('\n')[319] || '');
ok(line.includes('نقل شحنة بالشاحنة'), 'وصف بند الفاتورة الضريبية بقى «بالشاحنة»', line.slice(0, 90));
ok(!/تريلا/.test(line), 'مفيش «تريلا» في بند الفاتورة');
ok(!/تريلا/.test(read('public/snt/quote.js').split('\n')[84] || ''), '«من الدبابة حتى التريلا» اتغيرت');

// ---- ٣) أسماء الأنواع ما اتغيرتش (قيم قاعدة البيانات) ----
const meta = read('meta.js');
for (const t of ['تريلا ستارة', 'تريلا فرش (سطحة)', 'تريلا لوبد (معدات ثقيلة)', 'قلاب']) {
  ok(meta.includes(t) || read('public/snt/quote.js').includes(t), 'اسم النوع «' + t + '» زي ما هو');
}
const sq = read('public/snt/quote.js');
ok(sq.includes("'تريلا ستارة'") && sq.includes("'تريلا فرش (سطحة)'"), 'مفاتيح قاموس الأنواع ما اتلمستش');

// ---- ٤) قاموس المطابقة يقبل القديم والجديد ----
const ip = read('intlprice.js');
const cols = (ip.split('\n')[9] || '');
ok(cols.includes("'نوع التريلا'") && cols.includes("'نوع الشاحنة'"), 'قاموس العناوين بيقبل الاسمين (توافق للخلف)', cols.slice(0, 120));

// ---- ٥) العرض الجديد ظاهر فعلاً ----
ok(read('public/app.js').includes("'نوع الشاحنة'"), 'عمود «نوع الشاحنة» في شاشة الأسعار');
ok(read('public/app.js').includes("'عدد الشاحنات المطلوبة *'"), '«عدد الشاحنات المطلوبة» في نموذج الطلب');
ok(read('public/trucks.html').includes('معدات ثقيلة ومركبات'), '«معدات ثقيلة» في جدول الأنواع');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
