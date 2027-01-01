'use strict';
// test/g4-UI-010.test.js — UI-010: بوابة العميل على شاشة أكبر من 820px ما ترسمش شريطين جانبيين.
// الشاشة بتتبني في portalShell (public/app.js). الفحص بيستخرج جسم الدالة من الملف وبيعدّ عناصر الشريط.
const { src, fnBody, ok, done } = require('./_g4');
const A = src('public/app.js');
const body = fnBody(A, 'function portalShell(cur, ...body) {');
ok(!!body, 'portalShell موجودة في public/app.js');
const b = body || '';
const asides = (b.match(/h\('aside'/g) || []).length;
const rails = (b.match(/dz-rail/g) || []).length;
ok(asides === 1, 'UI-010 · شريط جانبي واحد بس (<aside>) في البوابة', { asides });
ok(rails === 1, 'UI-010 · عنصر dz-rail واحد في الشاشة', { rails });
// الجريد: الشريط والمحتوى في حاوية واحدة dz-wrap (عمودين) — شريط تاني كان بينزل تحت في عمود 236px
ok(/class: 'dz-wrap'/.test(b), 'UI-010 · الشريط والمحتوى في حاوية dz-wrap واحدة');
ok(!/h\('aside'[\s\S]{0,4000}h\('aside'/.test(b), 'UI-010 · مفيش <aside> تاني جوه نفس الشاشة');
done('UI-010');
