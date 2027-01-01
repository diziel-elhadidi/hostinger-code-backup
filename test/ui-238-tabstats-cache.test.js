'use strict';
// test/ui-238-tabstats-cache.test.js — UI-238
// العيب: كل ضغطة على تاب في شاشة المهام كانت بتعيد بناء الشاشة كلها وتنده /api/taskstats من جديد.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf('async function fetchTaskStats(');
const fn = i > 0 ? SRC.slice(i, SRC.indexOf('async function pageTasksTabs(', i)) : '';
ok(!!fn, 'دالة جلب أرقام المهام موجودة');
ok(/S\.dzTaskStatsCache/.test(fn), 'الأرقام بتتخزن في كاش');
ok(/20000/.test(fn), 'الكاش عمره محدود (٢٠ ثانية) فمش بيعرض رقم قديم على طول');
ok(/force/.test(fn), 'فيه طريقة تجبر الجلب من جديد');
ok(/if \(d\) S\.dzTaskStatsCache = \{ at: Date\.now\(\), data: d \};/.test(fn), 'الكاش بيتحدّث بعد كل جلب ناجح');

// الشاشة نفسها بقت بتستخدم الكاش بدل نداء مباشر
ok(/const stats = await fetchTaskStats\(\);/.test(SRC), 'شاشة المهام بتستخدم الدالة المشتركة');
ok(SRC.indexOf("const stats = await fetch('/api/taskstats'") === -1, 'مفيش نداء مباشر لـ/api/taskstats جوه الشاشة');

// فتح الشاشة من القايمة بيلغي الكاش — فالرقم بيتحدّث لما تدخل الشاشة
ok(/k === 'tasks'\) \{ S\.dzTaskStatsCache = null; await pageTasksTabs/.test(SRC), 'فتح الشاشة من القايمة بيجيب الأرقام من جديد');

// التنقّل بين التابات لسه بيعيد الرسم (السلوك زي ما هو) — بس من غير نداء سيرفر
ok(/const pickScope = \(sc\) => \{ ui\.scope = sc; ui\.autoOnly = false; main\.replaceChildren\(\); pageTasksTabs\(main, openCode\); \};/.test(SRC), 'التنقّل بين التابات زي ما هو');
ok(/pageTasksTabs\(main, openCode\)/.test(SRC), 'الشاشة لسه بتفتح من نفسها');

// مفيش حاجة اتشالت: التابات الستة والتوبيبات القديمة لسه في الكود
for (const t of ['مهام البشر', 'مهام العمليات', 'كل المهام', 'محتاج مراجعة', 'مهام مولّدة', 'التطبيقات']) ok(SRC.indexOf(t) > -1, 'التاب لسه موجود: ' + t);

console.log('\nui-238: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
