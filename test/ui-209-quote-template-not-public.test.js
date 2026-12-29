'use strict';
// UI-209: قالب عرض السعر الرسمي مابقاش مفتوح بالرابط لأي حد — محتاج جلسة (بيانات عملاء وأسعار).
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const i = srv.indexOf('const PUB_HTML = new Set([');
const block = srv.slice(i, srv.indexOf(']);', i));
console.log('UI-209 — قالب العرض مش عام');
t(!block.includes("'/snt-quote.html'"), 'snt-quote.html مش في قايمة الصفحات العامة');
t(/PUB_HTML/.test(srv), 'آلية الصفحات العامة لسه شغالة لباقي الصفحات');
t(/snt-quote\.html/.test(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8')), 'القالب لسه بيتفتح من شاشة الموظفين (مفيش ميزة اتشالت)');
// UI-209 (قرار محمد ٢٩ ديسمبر ٢٠٢٦): الترويسة «ديزل» كبيرة وتحتها سطر صغير بالكيان القانوني
const Q = fs.readFileSync(path.join(__dirname, '..', 'public', 'snt-quote.html'), 'utf8');
t((Q.match(/<b class="q-co">ديزل<\/b>/g) || []).length === 3, 'الترويسة في الـ٣ صفحات باسم «ديزل»');
t((Q.match(/<span class="q-legal">شركة الشبكة العنكبوتية للنقل البري<\/span>/g) || []).length === 3, 'وتحتها سطر صغير بالكيان القانوني');
t(!/el\.textContent = d\.company;/.test(Q.replace(/q-legal[^;]*;/, '')), 'الاسم القانوني مش بيحل محل عنوان الماركة الكبير');
t(/q-legal/.test(Q) && /d\.company/.test(Q), 'السطر الصغير بيتحدّث من إعدادات الشركة لو اتغيّر');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
