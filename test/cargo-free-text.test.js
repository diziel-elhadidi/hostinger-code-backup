'use strict';
// test/cargo-free-text.test.js — CARGO-FREE-TEXT
// «بضاعة عامة» و«بضائع عامة» و«بضاعه عامه» كانوا بيتخزنوا كأنواع مختلفة في عمود cargo الحر.
const CT = require('../cargotext');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const names = [{ code: 'general', name_ar: 'بضاعة عامة' }, { code: 'food', name_ar: 'مواد غذائية' }];

ok(CT.canonical('بضائع عامة', names) === 'بضاعة عامة', '١) «بضائع عامة» بقت «بضاعة عامة»', CT.canonical('بضائع عامة', names));
ok(CT.canonical('بضاعه عامه', names) === 'بضاعة عامة', '٢) بالهاء كمان', CT.canonical('بضاعه عامه', names));
ok(CT.canonical('  بضاعة   عامة ', names) === 'بضاعة عامة', '٣) المسافات الزيادة');
ok(CT.canonical('general', names) === 'بضاعة عامة', '٤) الكود نفسه بيطابق', CT.canonical('general', names));
ok(CT.canonical('مواد غذائيه', names) === 'مواد غذائية', '٥) نوع تاني');
ok(CT.canonical('خشب زان', names) === 'خشب زان', '٦) نص مش في القايمة بيتساب زي ما هو');
ok(CT.canonical('', names) === null && CT.canonical(null, names) === null, '٧) الفاضي null');
ok(CT.matchKnown('حاجة غريبة', names) === null, '٨) matchKnown بترجّع null لغير المعروف');

const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'portal.js'), 'utf8');
const seg = src.slice(src.indexOf('function normalizeCargo('), src.indexOf('function normalizeCargo(') + 1800);
ok(/require\('\.\/cargotext'\)\.canonical/.test(seg), '٩) مسار البوابة بيستخدم التوحيد');

if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 9/9');
process.exit(0);
