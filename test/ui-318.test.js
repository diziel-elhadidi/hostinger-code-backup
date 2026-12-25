'use strict';
// test/ui-318.test.js — بند UI-318: seo.css بيقلب الصفحات غامق مع تفضيل النظام، والرئيسية مجبورة فاتح.
//
// العيب القديم: @media (prefers-color-scheme:dark) كان بيغيّر متغيرات :root على طول، فحتى الصفحة
// اللي عليها data-theme="light" كانت بتتقلب غامق على جهاز صاحبه مفضّل الغامق.
// الإصلاح: الاستعلام محصور في :root:not([data-theme="light"]) — التفضيل بيحترم الثيم المفروض.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'seo.css'), 'utf8');

ok(!/@media \(prefers-color-scheme:dark\)\{:root\{/.test(CSS), 'UI-318: مفيش قلب غامق على :root من غير شرط');
const scoped = (CSS.match(/:root:not\(\[data-theme="light"\]\)/g) || []).length;
ok(scoped >= 2, 'UI-318: كل قواعد الوضع الغامق محصورة بـ:not([data-theme="light"])', String(scoped));
ok(/@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\)\{--bg:/.test(CSS), 'UI-318: متغيرات الغامق لسه موجودة (الوضع الغامق مش اتشال)');
ok(/@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\) \.sx-logo \.lg-l\{display:none\}/.test(CSS), 'UI-318: شعار الوضع الغامق كمان محصور');

console.log((fail ? 'FAIL' : 'OK') + ' ui-318 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
