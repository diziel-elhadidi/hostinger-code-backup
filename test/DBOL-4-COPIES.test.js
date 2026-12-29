'use strict';
// ============================================================================
// test/DBOL-4-COPIES.test.js — البند: DBOL-4-COPIES
//   «البوليصة نفسها كميزة — أربع نسخ حسب الدور (عميل · ناقل · وكيل · ديزل) بألوان مختلفة،
//    وكل نسخة بتحمل رقم البوليصة والنسخة والتاريخ والإصدار ورقم الطلب والمراجع الخارجية»
//   node test/DBOL-4-COPIES.test.js
// ============================================================================
const N = require('./_named')('DBOL-4-COPIES');
const D = N.boot();
const B = N.req('bol');

const snap = {
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية' },
  cargo: { desc: 'حديد', tons: 20 },
  truck: { plate: 'ABC-123' },
  client_no: 'CLI-777',
  contractor: { name: 'مقاول النور', bol_no: 'CON-888' },
  money: { client_total: 12000, supplier_total: 10000, admin3: 360, offer_code: 'OF-2026-55' },
};
const bol = B.issue({ opCode: 'OP-C4-1', snapshot: snap, isTest: true }, 'mohamed');
const full = B.get(bol.id);

const ROLE_COPIES = [['client', 'نسخة العميل'], ['carrier', 'المشغّلة'], ['agent', 'الوكيل'], ['internal', 'داخلية']];
for (const [key, label] of ROLE_COPIES) {
  let html = '';
  try { html = B.printHtml(full, key, { gate: false }) || ''; } catch (e) { html = ''; }
  N.ok(html.length > 1000, 'نسخة ' + key + ' بتتطبع', 'طول: ' + html.length);
  N.ok(html.includes(bol.bol_no), 'نسخة ' + key + ': رقم البوليصة موجود');
  N.ok(html.includes(label), 'نسخة ' + key + ': اسمها على النسخة (' + label + ')');
  N.ok(/v1\b/.test(html) || html.includes('v1'), 'نسخة ' + key + ': رقم الإصدار ظاهر');
  N.ok(html.includes('OF-2026-55'), 'نسخة ' + key + ': رقم الطلب ظاهر');
  N.ok(html.includes('CLI-777') && html.includes('CON-888'), 'نسخة ' + key + ': المراجع الخارجية ظاهرة');
  N.ok(html.includes('الإصدار') && html.includes('التاريخ'), 'نسخة ' + key + ': خانات الإصدار والتاريخ موجودة');
}
// ألوان مختلفة لكل نسخة
const colors = ROLE_COPIES.map(([k]) => B.BOL_COPIES[k].color);
N.ok(new Set(colors).size === 4, 'النسخ الأربعة بأربع ألوان مختلفة', colors.join(' · '));
N.done();
