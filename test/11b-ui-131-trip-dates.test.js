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

// ٢) المقارنة في الواجهة — بندور على القاعدة نفسها مش على شكل السطر
ok(SRC.includes("miss.push('آخر ميعاد تسليم بعد تاريخ التحميل')"), 'قاعدة الرفض (تسليم قبل تحميل) موجودة في مسار الإرسال');
ok(SRC.includes("'آخر ميعاد تسليم مينفعش يكون قبل تاريخ التحميل'"), 'رسالة واضحة لو التسليم قبل التحميل وقت الإرسال');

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

// ٤) السلوك: بنشغّل سطر التحقق الحقيقي من المصدر بقيم مضروبة — الرفض لازم يحصل فعلًا
const lineAround = (marker) => {
  const i = SRC.indexOf(marker); if (i < 0) return '';
  const a = SRC.lastIndexOf('\n', i) + 1; let b = SRC.indexOf('\n', i); if (b < 0) b = SRC.length;
  return SRC.slice(a, b);
};
const preLine = lineAround("miss.push('آخر ميعاد تسليم بعد تاريخ التحميل')");
ok(preLine.length > 20, 'سطر التحقق قبل الإرسال اتلقى في المصدر', preLine.slice(0, 60));
if (preLine.length > 20) {
  const runPre = new Function('pdate', 'dlv', 'mode', 'wiz1Val', 'isoDate', 'miss', preLine);
  const wiz1Val = (k, el) => el.value;
  const m1 = [];
  runPre({ value: '2026-12-25' }, { value: '2026-12-20' }, { value: 'حجز مسبق' }, wiz1Val, isoDate, m1);
  ok(m1.includes('آخر ميعاد تسليم بعد تاريخ التحميل'), 'السلوك: تسليم قبل التحميل ← الرفض بيحصل', JSON.stringify(m1));
  const m2 = [];
  runPre({ value: '2026-12-25' }, { value: '2026-12-27' }, { value: 'حجز مسبق' }, wiz1Val, isoDate, m2);
  ok(m2.length === 0, 'السلوك: تسليم بعد التحميل ← مفيش رفض', JSON.stringify(m2));
  const m3 = [];
  runPre({ value: '2026-12-25' }, { value: '2026-12-20' }, { value: 'فوري' }, wiz1Val, isoDate, m3);
  ok(m3.length === 0, 'السلوك: بره الحجز المسبق القاعدة مش بتشتغل', JSON.stringify(m3));
}
const submitLine = lineAround("'آخر ميعاد تسليم مينفعش يكون قبل تاريخ التحميل'");
ok(submitLine.length > 20, 'سطر رسالة الرفض وقت الإرسال اتلقى في المصدر', submitLine.slice(0, 60));
if (submitLine.length > 20) {
  const err = { textContent: '' };
  const runSubmit = new Function('pdate', 'dlv', 'mode', 'isoDate', 'err', submitLine);
  runSubmit({ value: '2026-12-25' }, { value: '2026-12-20' }, { value: 'حجز مسبق' }, isoDate, err);
  ok(err.textContent === 'آخر ميعاد تسليم مينفعش يكون قبل تاريخ التحميل', 'السلوك: الإرسال بيوقف ويطلع الرسالة', err.textContent);
  const err2 = { textContent: '' };
  runSubmit({ value: '2026-12-25' }, { value: '2026-12-27' }, { value: 'حجز مسبق' }, isoDate, err2);
  ok(err2.textContent === '', 'السلوك: التواريخ السليمة بتعدي', err2.textContent);
}

// ٤) الحجز المسبق اللي جاي من الرئيسية بيتحط في المنتقي بشكله الصح
ok(/pdate\.value = String\(ap\.date \|\| ''\)/.test(SRC), 'ميعاد الحجز المسبق بيتحط ISO في منتقي التاريخ');

console.log('\n11b-ui-131: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
