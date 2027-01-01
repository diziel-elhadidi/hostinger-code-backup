'use strict';
// test/p32-single-source.test.js — بند ٣٢ (PH-02-F03): مصدر واحد لعداد الفرص
//   تعريف «الفرصة المفتوحة» في مكان واحد (meta.CLOSED_STAGES / isOpenLead) والواجهة تاخده من السيرفر.
const fs = require('node:fs'), path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const M = require('../meta');
ok(Array.isArray(M.CLOSED_STAGES) && M.CLOSED_STAGES.length === 2, 'تعريف واحد: CLOSED_STAGES = مرحلتين', JSON.stringify(M.CLOSED_STAGES));
ok(Array.isArray(M.FIXED.closed_stages) && M.FIXED.closed_stages.join('|') === M.CLOSED_STAGES.join('|'), 'الواجهة بتاخد closed_stages من نفس المصدر (FIXED)', JSON.stringify(M.FIXED.closed_stages));
ok(M.isOpenLead({ stage: 'تم الفوز' }) === false, 'تم الفوز = مش مفتوحة');
ok(M.isOpenLead({ stage: 'مفقودة' }) === false, 'مفقودة = مش مفتوحة');
ok(M.isOpenLead({ stage: 'قيد التفاوض' }) === true, 'قيد التفاوض = مفتوحة');
ok(M.isOpenLead({}) === true, 'بدون مرحلة = مفتوحة (زي العداد)');

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(!/filter\(x => !\['تم الفوز', 'مفقودة'\]\.includes\(x\)\)/.test(app), 'app.js: فلتر المراحل ما بقاش فيه تكرار مكتوب');
ok(/S\.meta\.lists\.closed_stages/.test(app), 'app.js: الفلتر بيقرأ closed_stages من الميتا');

const comp = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
ok(!/st === 'مفقودة' \|\| st === 'تم الفوز'/.test(comp), 'compute.js: ما بقاش فيه تكرار للمرحلتين');
const inc = fs.readFileSync(path.join(__dirname, '..', 'incomplete.js'), 'utf8');
ok(!/\['تم الفوز', 'مفقودة'\]\.includes\(st\)/.test(inc), 'incomplete.js: بياخد المراحل من meta');

console.log(fails ? '\nفشل ' + fails + ' فحص' : '\nكل الفحوص نجحت');
process.exit(fails ? 1 : 0);
