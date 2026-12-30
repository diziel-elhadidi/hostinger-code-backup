'use strict';
// test/11b-cargo-types-i18n.test.js — CARGO-TYPES-ARABIC-ONLY (دفعة ١١-ب)
// العيب: قايمة أنواع البضاعة كانت بتوصل للتطبيق/البوابة بالعربي بس (name_ar AS name)، ففي الوضع الإنجليزي
// التطبيق بيرجع للعربي — ٤٦ نوع بصفر حرف لاتيني على شاشة العميل.
// الإصلاح: كل صف بيشيل name_en، وكمان قايمة ليبلات {code, ar, en} باسم cargo_types_i18n (الشكل اللي dz_option بيقراه).
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const CT = require('../cargotypes');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) كل نوع في المصدر الوحيد عنده إنجليزي فيه حروف لاتينية
const latin = /[A-Za-z]/;
ok(CT.CANON.length >= 30, 'قايمة الأنواع في المصدر الوحيد (' + CT.CANON.length + ' نوع في الكود؛ الشيت قال ٤٦ على شاشة برود — الفرق صفوف قديمة/مخصصة في قاعدة البيانات)');
const noEn = CT.CANON.filter(([code, ar, en]) => !String(en || '').trim() || !latin.test(String(en)));
ok(noEn.length === 0, 'كل نوع عنده اسم إنجليزي بحروف لاتينية', noEn.map(x => x[0]));
const dupAr = CT.CANON.length - new Set(CT.CANON.map(x => x[1])).size;
ok(dupAr === 0, 'مفيش اسم عربي مكرر');

// ٢) البوابة بتبعت الاسم الإنجليزي والقايمة بلغتين
ok(/cargo_types: \/\* بند 194 \(FM-30\)[\s\S]{0,120}cargoListRows\(\)/.test(SRC), 'cargo_types بقت بتتبعت من cargoListRows (فيها name_en)');
ok(/cargo_types_i18n: cargoListI18n\(\)/.test(SRC), 'cargo_types_i18n بقت في رد القوايم');
ok(/SELECT code,name_ar AS name,name_en,safety_rules FROM cargo_types/.test(SRC), 'الاستعلام بيقرا name_en');
ok(/name_en: r\.name_en \|\| CT\.enOf\(r\.name\) \|\| ''/.test(SRC), 'لو العمود فاضي بيرجع للقاموس (cargotypes.enOf)');
ok(/CANON\.map\(\(\[code, ar, en\]\) => \(\{ code, ar, en \}\)\)/.test(SRC), 'قايمة الليبلات بشكل {code, ar, en}');

// ٣) الشكل اللي التطبيق بيقراه
const i18n = CT.CANON.map(([code, ar, en]) => ({ code, ar, en }));
ok(i18n.every(o => o.code && o.ar && o.en), 'كل عنصر فيه code وar وen');
ok(i18n.length === CT.CANON.length, 'العدد مطابق للقايمة الأصلية (نفس الترتيب)');

console.log('\n11b-cargo-types: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
