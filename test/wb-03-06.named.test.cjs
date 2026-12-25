'use strict';
// WB-03-06: مفيش مكالمة خالص — واجهة الويب مابتبنيش أي رابط tel: (فحص مصدر الواجهة، مفيش متصفح).
const N = require('./_named')('WB-03-06');
const app = N.read('public/app.js');
const hits = app.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /href:\s*'tel:|href:\s*`tel:|href="tel:|telHref\(/.test(l));
N.ok(app.length > 1000 && !hits.length, 'public/app.js مافيهوش بناء/استخدام روابط tel:', 'سطور=' + hits.map((h) => h[0]).join(','));
N.done();
