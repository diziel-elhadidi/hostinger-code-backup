'use strict';
// ============================================================================
// test/BOL-ADMIN-INTERNAL.test.js — البند: BOL-ADMIN-INTERNAL
//   «الإداري ٣٪ داخلي — البوليصة ما تطبعش سطر «إداري ٣٪» للعميل (admin3 معلّم داخلي فقط)»
//   node test/BOL-ADMIN-INTERNAL.test.js
// ============================================================================
const N = require('./_named')('BOL-ADMIN-INTERNAL');
const D = N.boot();
const B = N.req('bol');
const bol = B.issue({ opCode: 'OP-AI-1', snapshot: { route: { from_place: 'أ', to_place: 'ب' }, cargo: { desc: 'خشب' }, money: { client_total: 12000, supplier_total: 10000, admin3: 360 } }, isTest: true }, 'mohamed');
const full = B.get(bol.id);
const html = (k) => { try { return B.printHtml(full, k, { gate: false }) || ''; } catch (e) { return ''; } };

const internal = html('internal');
// ٣١ ديسمبر ٢٠٢٦: السطر بيتطبع من `money.admin3` (الداخلي)، والنسبة جنبه بتظهر لما اللقطة تحمل
  // تفصيل القاعدة (rule.pct.admin) — زي أي نقلة حقيقية. اللقطة الاصطناعية هنا مفيهاش rule، فبنتأكد من السطر والمبلغ.
  N.ok(/<th>إداري/.test(internal), '١) النسخة الداخلية فيها سطر «إداري»');
N.ok(internal.includes('360'), '٢) ومبلغ الإداري ظاهر على الداخلية');
for (const k of ['client', 'carrier', 'agent', 'staff', 'receiver']) {
  const h = html(k);
  N.ok(!/<th>إداري/.test(h), '٣) نسخة ' + k + ': مفيش سطر «إداري» خالص');
  N.ok(!h.includes('360'), '٤) نسخة ' + k + ': مبلغ الإداري مش ظاهر');
}
N.ok(/copyKey === 'internal'/.test(N.read('bol.js')), '٥) الشرط في الكود على النسخة الداخلية بس');
N.done();
