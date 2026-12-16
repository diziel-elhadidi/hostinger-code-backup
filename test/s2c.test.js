'use strict';
// S2(ج)+S3 بقرار محمد (ثابت): حالة المجموع «مدفوعة» بس لما المدفوع ≥ المستحق، وإلا «مدفوعة جزئيًا»/«غير مدفوعة». والدفع المبكر للقسط مسموح بتاريخ السيرفر.
const fs = require('fs'), path = require('path'); const fail = [];
const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); const P = rd('payments.js'), I = rd('installments.js');
if (!/paid >= scope\.due - 0\.01 \? 'مدفوعة' : \(paid > 0 \? 'مدفوعة جزئيًا' : 'غير مدفوعة'\)/.test(P) || !/remaining, state \}/.test(P)) fail.push('state في summary ناقص');
if (/تاريخ السداد قبل استحقاق القسط/.test(I)) fail.push('رفض الدفع المبكر لسه موجود');
if (!/const paidOn = todayISO\(\)/.test(I) || !/paid_at=\?/.test(I)) fail.push('تاريخ السيرفر اتغيّر');
if (!/amount > remaining \+ 0\.01/.test(P)) fail.push('سقف الدفعة بالمتبقي اتشال');
// منطق الحالة
const st = (due, paid) => paid >= due - 0.01 ? 'مدفوعة' : (paid > 0 ? 'مدفوعة جزئيًا' : 'غير مدفوعة');
if (st(1000, 999) !== 'مدفوعة جزئيًا' || st(1000, 1000) !== 'مدفوعة' || st(1000, 0) !== 'غير مدفوعة') fail.push('منطق الحالة');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK s2c 5 static checks');
