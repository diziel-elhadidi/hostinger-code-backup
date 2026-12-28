'use strict';
// test/g4-UI-051.test.js — UI-051: مفيش نوافذ المتصفح الأصلية (confirm/prompt) في public/app.js
//   جنب askConfirm/askText بتوع النظام. الفحص بيمشي على أسطر الملف ويعدّ النداءات الفعلية.
//   استثناءين مش نوافذ متصفح: ev.prompt() بتاع BeforeInstallPromptEvent، و confirm() المحلية بتاعة الحوار.
const { src, ok, done } = require('./_g4');
const A = src('public/app.js');
const lines = A.split('\n');
const hits = (re) => lines.map((l, n) => [n + 1, l]).filter(([, l]) => re.test(l));
const native = hits(/(^|[^A-Za-z0-9_$.])(confirm|prompt)\s*\(/)
  .filter(([, l]) => !/\bev\.prompt\(\)/.test(l))
  .filter(([, l]) => !/if \(e\.key === 'Enter'\) confirm\(\);/.test(l));
ok(native.length === 0, 'UI-051 · صفر confirm()/prompt() أصلي في app.js', { count: native.length, first: native.slice(0, 5).map(([n]) => n) });
ok(/await askConfirm\(/.test(A) && /await askText\(/.test(A), 'UI-051 · askConfirm/askText مستخدمين فعلاً');
ok(/function askConfirm\(/.test(A) && /function askText\(/.test(A), 'UI-051 · askConfirm/askText موجودين كبديل النظام');
ok(!/\bwindow\.confirm\b|\bwindow\.prompt\b/.test(A), 'UI-051 · مفيش window.confirm/window.prompt');
done('UI-051');
