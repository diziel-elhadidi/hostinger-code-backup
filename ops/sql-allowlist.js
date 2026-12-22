'use strict';
// ops/sql-allowlist.js — كل استثناء لازم سبب مكتوب. الشكل:
//   { file: 'compute.js', match: 'جزء من نص الاستعلام', why: 'السبب بالتفصيل — ليه آمن' }
// match = جزء من نص الاستعلام نفسه (مش رقم سطر) عشان السطور لما تتحرك الاستثناء يفضل صح.
// الاستثناءات بتتطبع في التقرير مع سببها — مش بتختفي.
module.exports = [
  {
    file: 'compute.js',
    match: 'SELECT * FROM "\' + ent + \'"',
    why: 'ent متحقَّق قبلها بسطر: if (!M.entities[ent]) throw — القيمة مفتاح من خريطة الكيانات الثابتة مش من المستخدم، والقيم parameterized (?, ?, lim, off).',
  },
  {
    file: 'retention.js',
    match: 'LIMIT ${B}',
    why: 'B حجم الدفعة: رقم مقصوص قبلها بـMath.max(1, Math.min(50000, ...)) — مفيش أي نص من المستخدم يدخل الاستعلام.',
  },
];
