'use strict';
// ============================================================================
// test/uj-aging-install.test.js — UJ-AGING-INSTALL
//   تقرير التقادم (0-30 / 31-60 / 61-90 / +90) بيضم الأقساط المتأخرة في نفس السلال،
//   وعمود installments منفصل عشان يبان إن جزء المتأخر أقساط مش فواتير نقل.
//   الدليل: على release 5cb92cf480 مفيش mergeInstallmentAging والتقرير مابيشوفش الأقساط.
//   node test/uj-aging-install.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db, getSettings: () => ({}), now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null } };

let K;
try { K = require(process.env.COMPUTE_JS || '../compute'); } catch (e) { console.log('✗ تحميل compute فشل: ' + e.message); process.exit(1); }
ok(typeof K.mergeInstallmentAging === 'function', '٠) mergeInstallmentAging موجودة (على الكود القديم مش موجودة)');
if (typeof K.mergeInstallmentAging !== 'function') { console.log('\nFAILED: ' + fails); process.exit(1); }

const today = '2026-12-22';
const back = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const r2 = (v) => Math.round(v * 100) / 100;

// صف موجود بالفعل: عميل عنده فاتورة نقل متأخرة ١٠ أيام بـ 500
const rows = [{ code: 'CL-1', name: 'شركة النور', phone: '', cur: 'جنيه', b0: 500, b30: 0, b60: 0, b90: 0, total: 500, fx_overdue: [], credit_limit: 0 }];
const par = new Map([['CL-1', { name: 'شركة النور', credit_limit: 2000 }], ['CL-2', { name: 'شركة الأمل' }]]);
const overdue = [
  { plan: 'INS-1', party: 'CL-1', party_name: 'شركة النور', seq: 2, due_date: back(45), amount: 300, left: 300, currency: 'جنيه' },   // 45 يوم ← سلة 31-60
  { plan: 'INS-2', party: 'CL-2', party_name: 'شركة الأمل', seq: 1, due_date: back(120), amount: 1200, left: 1200, currency: 'جنيه' }, // 120 يوم ← +90 وعميل جديد
  { plan: 'INS-1', party: 'CL-1', party_name: 'شركة النور', seq: 1, due_date: back(5), amount: 200, left: 0, currency: 'جنيه' },        // مسدد بالكامل ← يتجاهل
];

{ const out = K.mergeInstallmentAging(rows.map((r) => Object.assign({}, r)), overdue, { today, base: 'جنيه', par });
  const c1 = out.find((r) => r.code === 'CL-1');
  ok(out.length === 2, '١) العميل الجديد اتعمله صف', String(out.length));
  ok(c1.b0 === 500, '١) الفاتورة القديمة زي ما هي في 0-30', String(c1.b0));
  ok(c1.b30 === 300, '١) القسط المتأخر 45 يوم دخل سلة 31-60', String(c1.b30));
  ok(c1.installments === 300, '١) عمود الأقساط = 300 بس (المتأخر أقساط)', String(c1.installments));
  ok(c1.total === 800, '١) الإجمالي = فاتورة + قسط', String(c1.total));
  const c2 = out.find((r) => r.code === 'CL-2');
  ok(c2 && c2.b90 === 1200 && c2.total === 1200, '١) قسط 120 يوم ← سلة +90', JSON.stringify(c2 && { b90: c2.b90, total: c2.total }));
  ok(c2 && c2.name === 'شركة الأمل', '١) اسم العميل الجديد من دليل الأطراف', c2 && c2.name);
  ok(c1.installments === 300 && c2.installments === 1200, '١) القسط المسدد بالكامل ماتحسبش', JSON.stringify({ c1: c1.installments, c2: c2.installments })); }

// ٢) المجاميع بتتحسب بعد الدمج — مجموع السلال = مجموع الصفوف
{ const out = K.mergeInstallmentAging(rows.map((r) => Object.assign({}, r)), overdue, { today, base: 'جنيه', par });
  const t = out.reduce((a, r) => ({ b0: r2(a.b0 + r.b0), b30: r2(a.b30 + r.b30), b60: r2(a.b60 + r.b60), b90: r2(a.b90 + r.b90), total: r2(a.total + r.total) }), { b0: 0, b30: 0, b60: 0, b90: 0, total: 0 });
  ok(t.total === 2000 && t.b0 + t.b30 + t.b60 + t.b90 === t.total, '٢) مجموع السلال = الإجمالي = 2000', JSON.stringify(t)); }

// ٣) فلتر عميل واحد (شاشة عميل معين) — الأقساط برّه الفلتر ماتدخلش
{ const out = K.mergeInstallmentAging([], overdue, { today, base: 'جنيه', par, filter: { parties: [{ code: 'CL-2' }] } });
  ok(out.length === 1 && out[0].code === 'CL-2', '٣) الفلتر بيمنع أقساط العملاء التانيين', JSON.stringify(out.map((r) => r.code))); }

// ٤) الربط: aging() نفسها بتنادي الدمج بأقساط installments.overdueAll()
{ const src = fs.readFileSync(process.env.COMPUTE_JS || path.join(__dirname, '..', 'compute.js'), 'utf8');
  ok(/mergeInstallmentAging\(rows, require\('\.\/installments'\)\.overdueAll\(\)/.test(src), '٤) aging بندمج الأقساط المتأخرة فعلياً');
  ok(/row\.installments = round2/.test(src), '٤) عمود الأقساط منفصل عن المتأخر بالجنيه'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
