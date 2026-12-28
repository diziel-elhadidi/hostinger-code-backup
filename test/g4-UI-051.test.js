'use strict';
// test/g4-UI-051.test.js — UI-051: مفيش نوافذ المتصفح الأصلية (confirm/prompt) في public/app.js
// جنب askConfirm/askText بتوع النظام. الفحص بيمشي على أسطر الملف ويعدّ النداءات الفعلية.
const { src, ok, done } = require('./_g4');
const A = src('public/app.js');
const lines = A.split('\n');
const hits = (re) => lines.map((l, n) => [n + 1, l]).filter(([, l]) => re.test(l));
const conf = hits(/(^|[^A-Za-z0-9_$])confirm\s*\(/);
const prom = hits(/(^|[^A-Za-z0-9_$])prompt\s*\(/);
ok(conf.length === 0, 'UI-051 · صفر confirm() أصلي في app.js', { count: conf.length, first: conf.slice(0, 3).map(([n]) => n) });
ok(prom.length === 0, 'UI-051 · صفر prompt() أصلي في app.js', { count: prom.length, first: prom.slice(0, 3).map(([n]) => n) });
// النظام عنده البديلين — لو اتشالوا برضه البند مش متحقق
ok(/function askConfirm\(/.test(A) && /function askText\(/.test(A), 'UI-051 · askConfirm/askText موجودين كبديل النظام');
done('UI-051');
