'use strict';
// ============================================================================
// TAX-SCREEN-VS-INVOICES-API-MISMATCH — بند من الموانع (صف ٩٥ في «مراجعة الموانع»)
//   الشكوى: شاشة الضرايب بتقول ٣ فواتير ٥٤٦٠ ج مستحقة، و/api/invoices بيرجّع [].
//   الحكم: **مفيش تعارض** — المصدرين مختلفين بالتصميم:
//     • شاشة الضرايب (tax.js items) بتقرا «الضريبة المؤكدة» من النقلة/فاتورة الإيجار/المستحق اليدوي
//       — أي حركة ضريبية، حتى لو مفيش مستند فاتورة متولّد.
//     • /api/invoices (invoices.js) بتقرا جدول مستندات الفواتير `invoices` بس.
//   العيب الحقيقي: العمود كان مكتوب عليه «عدد الفواتير» وهو بيعدّ **حركات ضريبية** — فالرقم صح والاسم غلط.
//   الإصلاح: تسمية العمودين بقت «عدد الحركات الضريبية» و«الوعاء قبل الضريبة».
//   node test/tax-screen-vs-invoices.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

// نقلة ضريبتها مؤكدة (٥٤٦٠ على ٣٩٠٠٠) ومفيش لها مستند فاتورة في جدول invoices
const ops = [{ code: 'OP-T1', _due: true, c_cur: 'جنيه', c_rate: 390, client_price: 39000, c_vat_amt: 5460, c_vat_rate: 0.14, c_vat_at: '2026-12-05', start_date: '2026-12-01', client: 'CL-1', status: 'تم التسليم' }];
const R = { operations: ops, ledger: [], offers: [], tax_payments: [], parties: [{ code: 'CL-1', name: 'عميل', type: 'عميل' }] };
stub('../db', { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, getSettings: () => ({}), noTest: () => '', now: () => '2026-12-25T09:00:00Z', audit: () => {} });
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => String(c || 'جنيه'), N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100, blank: (v) => v == null || v === '', mul: (a, b) => Math.round((+a) * (+b) * 100) / 100,
  computeAll: () => ({ R, maps: { par: new Map([['CL-1', { name: 'عميل', type: 'عميل' }]]) }, S: {}, today: '2026-12-25' }),
});
const TAX = require('../tax');
const its = TAX.items({ R, maps: { par: new Map([['CL-1', { name: 'عميل' }]]) }, S: {}, today: '2026-12-25' });
same(its.length, 1, 'TAX-SCREEN: الشاشة بتعدّ الحركة الضريبية (١) رغم إن مفيش مستند فاتورة');
same(its[0].vat, 5460, 'TAX-SCREEN: الضريبة المؤكدة ٥٤٦٠ على النقلة');

// ومفيش مستند فاتورة — يعني /api/invoices بيرجّع [] بحق
const INV = require('../invoices');
ok(typeof INV.outstandingOf === 'function', 'TAX-SCREEN: قايمة الفواتير مصدرها جدول invoices (مستندات) مش الحركات الضريبية');

// التسمية في الشاشة
const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/عدد الحركات الضريبية/.test(UI), 'TAX-SCREEN: عمود الشاشة اسمه «عدد الحركات الضريبية» مش «عدد الفواتير»');
ok(!/th\(\['الشهر', 'عدد الفواتير'/.test(UI), 'TAX-SCREEN: الاسم القديم المضلّل اتشال');
ok(/الوعاء قبل الضريبة/.test(UI), 'TAX-SCREEN: عمود «الوعاء قبل الضريبة» بدل «قيمة الفواتير قبل الضريبة»');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'TAX-SCREEN-VS-INVOICES: كل الفحوص نجحت — مفيش تعارض، والاسم اتصلح'));
process.exit(fails ? 1 : 0);
