'use strict';
// test/diesel-negative-two-paths-1231.test.js — DIESEL-NEGATIVE-TWO-PATHS (٣١ ديسمبر ٢٠٢٦، قرار main)
//   split() كان بيرفض نصيب ديزل السالب، وbuild() بيدّي تحذير ويكمّل ⇒ مسارين لسلوك واحد.
//   القرار: الاتنين يرفضوا بنفس الكود DIESEL_NEGATIVE.
//   node test/diesel-negative-two-paths-1231.test.js
const MR = require('../moneyrule');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// تأمين ١٩٪ + مالك ٩٠٪ ⇒ المالك + التأمين + الوكيل > الأساس ⇒ ديزل سالب
// ديزل ٢٪ − إداري ٣٪ − وكيل ٢٪ ⇒ صافي سالب في build و split
const CFG_NEG = { owner: 0.80, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0, diesel: 0.02, ins_mode: 'percent', ins_off: false };
const b = MR.build(80000, { cfg: CFG_NEG, hasAgent: true });
ok(b.ok === false, 'build بيرفض نصيب ديزل السالب', { ok: b.ok, code: b.code });
ok(b.code === 'DIESEL_NEGATIVE', 'build بنفس كود split (DIESEL_NEGATIVE)', b.code);
ok(typeof b.message === 'string' && b.message.includes('بالسالب'), 'الرسالة بتقول السبب', b.message);
ok(b.diesel === 0, 'مفيش ديزل وهمي في الرد', b.diesel);
ok(b.shortfall > 0, 'العجز محسوب', b.shortfall);

const s = MR.split(98000, 80000, { cfg: CFG_NEG, hasAgent: true });
ok(s.ok === false && s.code === 'DIESEL_NEGATIVE', 'split بيرفض بنفس الكود', s.code);

// الحالة السليمة تعدّي من الاتنين
const CFG_OK = { owner: 0.80, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0, diesel: 0.08, ins_mode: 'percent', ins_off: false };
const b2 = MR.build(80000, { cfg: CFG_OK, hasAgent: true });
ok(b2.ok === true, 'build بيعدّي في الحالة السليمة', b2.code);
const s2 = MR.split(b2.pre_vat, 80000, { cfg: CFG_OK, hasAgent: true });
ok(s2.ok === true, 'split بيعدّي على نفس السعر', s2.code);
ok(s2.owner === b2.owner && s2.diesel === b2.diesel && s2.admin === b2.admin && s2.insurance_reserve === b2.insurance_reserve,
  'build و split بيدّوا نفس الأرقام على نفس السعر', { b: { o: b2.owner, d: b2.diesel, a: b2.admin, i: b2.insurance_reserve }, s: { o: s2.owner, d: s2.diesel, a: s2.admin, i: s2.insurance_reserve } });

console.log(fail ? `\nFAILED — ✓${pass} ✗${fail}` : `\nOK — ✓${pass} ✗0`);
process.exit(fail ? 1 : 0);
