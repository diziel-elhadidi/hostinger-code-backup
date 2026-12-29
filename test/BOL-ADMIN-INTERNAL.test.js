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
N.ok(internal.includes('إداري ٣٪'), '١) النسخة الداخلية فيها سطر «إداري ٣٪»');
N.ok(internal.includes('360'), '٢) ومبلغ الإداري ظاهر على الداخلية');
for (const k of ['client', 'carrier', 'agent', 'staff', 'receiver']) {
  const h = html(k);
  N.ok(!h.includes('إداري'), '٣) نسخة ' + k + ': مفيش سطر «إداري» خالص');
  if (k === 'client') {
    // MONEY-BOL-SUM-GAP (قرار محمد ٢٩ ديسمبر ٢٠٢٦): العميل بيدفع رسوم الإدارة، فالمبلغ بيظهر على نسخته
    // بس باسم «رسوم إدارة» — من غير كلمة «إداري» ومن غير «٣٪».
    N.ok(/رسوم إدارة/.test(h) && h.includes('360'), '٤) نسخة العميل: المبلغ ظاهر باسم «رسوم إدارة»');
    N.ok(!/٣٪|3%/.test(h), '٤ب) نسخة العميل: مفيش «٣٪» على الورقة');
  } else {
    N.ok(!h.includes('360'), '٤) نسخة ' + k + ': مبلغ الإداري مش ظاهر');
  }
}
N.ok(/if \(_ck === 'internal'\)/.test(N.read('bol.js')), '٥) الشرط في الكود على النسخة الداخلية بس');
N.done();
