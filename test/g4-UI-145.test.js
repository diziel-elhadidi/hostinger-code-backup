'use strict';
// test/g4-UI-145.test.js — UI-145: تطبيق العميل مابينادي bols/:no/decision ولا pay/start ولا dues
//   ولا diversion ولا reports ولا projects ولا contracts.
//   الفحص: (١) السيرفر — المسارات موجودة ولا لأ. (٢) التطبيق — الحزمة المنشورة في الريبو بتنادي إيه.
const { src, ok, done } = require('./_g4');
const P = src('portal.js');
const BUNDLE = src('public/app/client/main.dart.js');
const server = [
  ['bols/:no/decision', /p\[1\] === 'bols' && p\[2\] && p\[3\] === 'decision'/],
  ['pay/start', /p\[1\] === 'pay' && p\[2\] === 'start'/],
  ['dues', /p\[1\] === 'dues'/],
  ['diversion', /p\[3\] === 'diversion'/],
  ['reports', /p\[1\] === 'reports'/],
  ['projects', /p\[1\] === 'projects'/],
  ['contracts', /p\[1\] === 'contracts'/],
];
for (const [n, re] of server) ok(re.test(P), 'UI-145 · السيرفر عنده ' + n);
// التطبيق (حزمة الويب المنشورة من diziel-apps): لازم ينادي كل مسار
const appCalls = [
  ['bols/:no/decision', /portal\/bols\/"[\s\S]{0,80}\/decision/],
  ['pay/start', /pay\/start/],
  ['dues', /"dues"|\/dues/],
  ['diversion', /diversion/],
  ['reports', /portal\/reports/],
  ['projects', /portal\/projects/],
  ['contracts', /portal\/contracts/],
];
const missing = appCalls.filter(([, re]) => !re.test(BUNDLE)).map(([n]) => n);
ok(missing.length === 0, 'UI-145 · تطبيق العميل بينادي المسارات السبعة', { missing });
done('UI-145');
