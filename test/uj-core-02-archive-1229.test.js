'use strict';
// test/uj-core-02-archive-1229.test.js — UJ-CORE-02 (٢٩ ديسمبر ٢٠٢٦)
// البند: أرشفة النقلات الأقدم من سنة + تصدير Excel. التيست بيقيس قاعدة الاختيار النقية والتصدير:
//   مين يدخل الأرشيف · مين يفضل وليه · الحد الزمني بالظبط · إن الصف المؤرشف مش بيتأرشف تاني · شكل الـCSV.
const A = require('../opsarchive');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

const NOW = '2026-12-29T00:00:00Z';

(function cutoff() {
  ok('١٢ شهر قبل ٢٩ ديسمبر ٢٠٢٦ = ٢٩ ديسمبر ٢٠٢٥', A.monthsAgo(NOW, 12) === '2025-12-29', A.monthsAgo(NOW, 12));
  ok('٢٤ شهر = سنتين قبل', A.monthsAgo(NOW, 24) === '2024-12-29', A.monthsAgo(NOW, 24));
  ok('تاريخ غلط بيرجع null', A.monthsAgo('مش تاريخ', 12) === null, A.monthsAgo('مش تاريخ', 12));
})();

(function dates() {
  ok('تاريخ النقلة من start_date', A.dateOf({ start_date: '2025-03-04' }) === '2025-03-04', A.dateOf({ start_date: '2025-03-04' }));
  ok('لو مفيش بدء بياخد آخر تفريغ', A.dateOf({ unload_done_at: '2025-05-06T10:00:00Z' }) === '2025-05-06', A.dateOf({ unload_done_at: '2025-05-06T10:00:00Z' }));
  ok('من غير تاريخ = null', A.dateOf({}) === null, A.dateOf({}));
})();

(function selection() {
  const rows = [
    { code: 'OP-OLD', status: 'مقفلة مالياً', start_date: '2025-01-10' },                    // داخل
    { code: 'OP-EDGE', status: 'مقفلة مالياً', start_date: '2025-12-29' },                   // على الحد بالظبط — داخل
    { code: 'OP-NEW', status: 'مقفلة مالياً', start_date: '2026-06-01' },                    // أحدث
    { code: 'OP-OPEN', status: 'في الطريق', start_date: '2025-01-10' },                      // مش مقفولة
    { code: 'OP-ARCH', status: 'مقفلة مالياً', start_date: '2025-01-10', is_archived: 1 },   // مؤرشفة
    { code: 'OP-DISP', status: 'مقفلة مالياً', start_date: '2025-01-10', open_incidents: 1 },// نزاع
    { code: 'OP-SHORT', status: 'مقفلة مالياً', start_date: '2025-01-10', open_shortages: 2 },// عجز
    { code: 'OP-NODATE', status: 'مقفلة مالياً' },                                           // مفيش تاريخ
  ];
  const sel = A.selectDue(rows, { months: 12, now: NOW });
  const due = sel.due.map((x) => x.code);
  ok('داخل: القديمة واللي على الحد بالظبط', due.length === 2 && due.includes('OP-OLD') && due.includes('OP-EDGE'), due);
  ok('الترتيب بالأقدم الأول', due[0] === 'OP-OLD', due);
  const by = new Map(sel.kept.map((k) => [k.code, k.reason]));
  ok('الجديدة TOO_NEW', by.get('OP-NEW') === 'TOO_NEW', [...by]);
  ok('غير المقفولة NOT_CLOSED', by.get('OP-OPEN') === 'NOT_CLOSED', [...by]);
  ok('المؤرشفة قبل كده ARCHIVED', by.get('OP-ARCH') === 'ARCHIVED', [...by]);
  ok('الحادثة المفتوحة OPEN_DISPUTE', by.get('OP-DISP') === 'OPEN_DISPUTE', [...by]);
  ok('العجز المفتوح OPEN_DISPUTE', by.get('OP-SHORT') === 'OPEN_DISPUTE', [...by]);
  ok('من غير تاريخ NO_DATE', by.get('OP-NODATE') === 'NO_DATE', [...by]);
  ok('الحد الزمني راجع في النتيجة', sel.cutoff === '2025-12-29', sel.cutoff);
  ok('كل سبب مكتوب عربي وإنجليزي', sel.kept.every((k) => k.reason_ar && k.reason_en), sel.kept[0]);
  ok('العدّات متطابقة مع القوايم', sel.counts.due === 2 && sel.counts.kept === 6, sel.counts);
})();

(function idempotent() {
  const first = A.selectDue([{ code: 'OP-1', status: 'مقفلة مالياً', start_date: '2025-01-01' }], { months: 12, now: NOW });
  ok('أول مرة: داخل', first.due.length === 1, first.due);
  const second = A.selectDue([{ code: 'OP-1', status: 'مقفلة مالياً', start_date: '2025-01-01', is_archived: 1 }], { months: 12, now: NOW });
  ok('تاني مرة بعد الأرشفة: مش داخل', second.due.length === 0 && second.kept[0].reason === 'ARCHIVED', second);
})();

(function csv() {
  const csv = A.toCsv([
    { code: 'OP-1', status: 'مقفلة مالياً', start_date: '2025-01-01', client: 'شركة; كبرى', truck: 'ط أ ب 123', driver: 'محمد', tons: 20 },
    { code: 'OP-2', status: 'مقفلة مالياً', start_date: '2025-02-01', client: 'عميل "خاص"', truck: '', driver: '', tons: 12.5 },
  ]);
  ok('البايت الأول BOM (يفتح في Excel عربي)', csv.charCodeAt(0) === 0xFEFF, csv.charCodeAt(0));
  const lines = csv.replace(/^\uFEFF/, '').trim().split('\r\n');
  ok('سطر عناوين + سطرين بيانات', lines.length === 3, lines.length);
  ok('العناوين بلغتين (إنجليزي — عربي)', /Code — الكود/.test(lines[0]) && /Tons — الطن/.test(lines[0]), lines[0]);
  ok('الفاصل منقوطة', lines[0].split(';').length === 7, lines[0].split(';').length);
  ok('القيمة اللي فيها فاصلة منقوطة متحوّطة', /"شركة; كبرى"/.test(lines[1]), lines[1]);
  ok('الاقتباس جوه القيمة بيتضاعف', /"عميل ""خاص"""/.test(lines[2]), lines[2]);
  ok('الاقتباس بيحصل عند اللزوم بس', A.csvCell('عادي') === 'عادي' && A.csvCell('a;b') === '"a;b"', [A.csvCell('عادي'), A.csvCell('a;b')]);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('UJ-CORE-02 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
