'use strict';
// test/11b-ui-131-trip-dates.test.js — UI-131 (دفعة ١١-ب)
// العيب: «تاريخ التحميل» خانة نص (يوم/شهر/سنة) و«آخر ميعاد تسليم» منتقي تاريخ — شكلين مختلفين،
// ومفيش min ولا مقارنة إن التسليم بعد التحميل في الواجهة (الغلط كان بيطلع من السيرفر تحت).
// الإصلاح: الاتنين منتقي تاريخ، والتسليم مالوش قيمة أصغر من التحميل، والمقارنة بتتراجع قبل الإرسال.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) الشكل: الاتنين منتقي تاريخ
ok(/const pdate = h\('input', \{ type: 'date'/.test(SRC), 'تاريخ التحميل منتقي تاريخ (type=date)');
ok(/const dlv = h\('input', \{ type: 'date'/.test(SRC), 'آخر ميعاد تسليم منتقي تاريخ (type=date)');
ok(!/placeholder: 'يوم\/شهر\/سنة'/.test(SRC), 'مفيش خانة نص «يوم/شهر/سنة» في فورم الطلب');
ok(/pdate\.addEventListener\('change', \(\) => \{ if \(pdate\.value\) dlv\.min = pdate\.value; \}\)/.test(SRC), 'min التسليم بيتحدّث من تاريخ التحميل');

// ٢) المقارنة في الواجهة
ok(/isoDate\(dlv\.value\) < isoDate\(pdate\.value\)\) miss\.push\('آخر ميعاد تسليم بعد تاريخ التحميل'\)/.test(SRC), 'التحقق بيمسك تسليم قبل تحميل (قبل الإرسال)');
ok(/err\.textContent = 'آخر ميعاد تسليم مينفعش يكون قبل تاريخ التحميل'/.test(SRC), 'رسالة واضحة لو التسليم قبل التحميل وقت الإرسال');

// ٣) isoDate بتفهم الشكلين
const iA = SRC.indexOf('const isoDate = (v) =>');
const iB = SRC.indexOf('\n', iA);
const line = SRC.slice(iA, iB);
ok(iA > 0, 'دالة isoDate موجودة');
const isoDate = new Function(line + '\nreturn isoDate;')();
ok(isoDate('2026-12-25') === '2026-12-25', 'تاريخ ISO من المنتقي بيعدي زي ما هو', isoDate('2026-12-25'));
ok(isoDate('25/12/2026') === '2026-12-25', 'الشكل القديم يوم/شهر/سنة لسه مقبول', isoDate('25/12/2026'));
ok(isoDate('2026-02-30') === '', 'تاريخ مستحيل مرفوض', isoDate('2026-02-30'));
ok(isoDate('') === '', 'فاضي مرفوض');

// ٤) الحجز المسبق اللي جاي من الرئيسية بيتحط في المنتقي بشكله الصح
ok(/pdate\.value = String\(ap\.date \|\| ''\)/.test(SRC), 'ميعاد الحجز المسبق بيتحط ISO في منتقي التاريخ');

console.log('\n11b-ui-131: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
