'use strict';
// ============================================================================
// بند CLIENT-APP-DUES-SCREEN (2681) — ملخّص المستحقات لشاشة العميل
//   node test/client/CLIENT-APP-DUES-SCREEN.test.cjs
//   بيثبت: الإجماليات (مستحق الآن · مدفوع · متأخر · قريب) صح، المتأخر مايتقالش
//   من غير تاريخ استحقاق، الترتيب (المتأخر الأول وبعده الأقرب)، والرد مفيهوش أي
//   حقل داخلي.
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const CD = require('../../clientdues');

// نفس شكل clientDuesFor في portal.js
const dues = [
  { bol_no: 'B-1', op_code: 'OP-1', total: 10000, paid: 4000, remaining: 6000, next: { k: 'balance', label: 'الباقي', due: 6000 }, due_date: '2026-12-20', milestones: [{ k: 'deposit', label: 'العربون', due: 0 }] },
  { bol_no: 'B-2', op_code: 'OP-2', total: 5000, paid: 5000, remaining: 0, next: null, due_date: '2026-12-01', milestones: [] },
  { bol_no: 'B-3', op_code: 'OP-3', total: 8000, paid: 0, remaining: 8000, next: { k: 'deposit', label: 'العربون', due: 2400 }, due_date: '2027-01-10', milestones: [] },
  { bol_no: 'B-4', op_code: 'OP-4', total: 2000, paid: 500, remaining: 1500, next: { k: 'half', label: 'النص', due: 500 }, due_date: null, milestones: [] },
];

const s = CD.summary(dues, { today: '2026-12-28' });

// ---- ١) الإجماليات ----
eq(s.totals.total, 25000, 'الإجمالي ٢٥٠٠٠');
eq(s.totals.paid, 9500, 'المدفوع ٩٥٠٠');
eq(s.totals.due_now, 15500, 'مستحق الآن ١٥٥٠٠');
eq(s.totals.overdue, 6000, 'المتأخر ٦٠٠٠ (B-1 بس — B-2 خلص)');
eq(s.counts.bols, 4, '٤ بوالص');
eq(s.counts.overdue, 1, 'بوليصة متأخرة واحدة');

// ---- ٢) المتأخر مايتقالش من غير تاريخ ----
const b4 = s.items.find((i) => i.bol_no === 'B-4');
eq(b4.overdue, false, 'B-4 من غير تاريخ استحقاق ⇒ مش متأخر');
eq(b4.due_date, null, 'B-4 مفيش تاريخ');
const b1 = s.items.find((i) => i.bol_no === 'B-1');
eq(b1.overdue, true, 'B-1 متأخر');
eq(b1.days_left, -8, 'B-1 متأخر ٨ أيام');

// ---- ٣) الترتيب: المتأخر الأول ----
eq(s.items[0].bol_no, 'B-1', 'الأول هو المتأخر');
eq(s.items[s.items.length - 1].bol_no, 'B-4', 'اللي من غير تاريخ في الآخر');

// ---- ٤) المستحق قريبًا ----
eq(s.counts.upcoming, 2, '٢ استحقاق جاي (B-1 مستبعد لأنه متأخر)');
eq(s.totals.upcoming, 2900, 'إجمالي القريب ٢٩٠٠ (٢٤٠٠ + ٥٠٠)');
eq(s.upcoming[0].bol_no, 'B-3', 'الأقرب استحقاقًا الأول');

// ---- ٥) البوليصة المدفوعة كاملة مش بتظهر كمستحق ----
const b2 = s.items.find((i) => i.bol_no === 'B-2');
eq(b2.remaining, 0, 'B-2 متبقي صفر');
eq(b2.overdue, false, 'B-2 مش متأخر رغم إن تاريخه فات');

// ---- ٦) فاضي ----
const e = CD.summary([], { today: '2026-12-28' });
eq(e.empty, true, 'مفيش مستحقات ⇒ empty');
eq(e.totals.due_now, 0, 'الإجمالي صفر');

// ---- ٧) مفيش أي حقل داخلي ----
const raw = JSON.stringify(s);
for (const bad of ['cost', 'margin', 'commission', 'profit', 'supplier', 'internal', 'note', 'ledger']) ok(!new RegExp(bad, 'i').test(raw), 'الرد مفيهوش ' + bad);

console.log(fails ? '\nFAILED ' + fails : '\nALL OK');
process.exit(fails ? 1 : 0);
