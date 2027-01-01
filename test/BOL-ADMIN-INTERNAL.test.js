'use strict';
// ============================================================================
// test/BOL-ADMIN-INTERNAL.test.js — البند: BOL-ADMIN-INTERNAL
//   «الإداري ٣٪ داخلي — البوليصة ما تطبعش سطر «إداري ٣٪» للعميل (admin3 معلّم داخلي فقط)»
//   node test/BOL-ADMIN-INTERNAL.test.js
// ============================================================================
const N = require('./_named')('BOL-ADMIN-INTERNAL');
const D = N.boot();
const B = N.req('bol');
// ١ يناير ٢٠٢٧: سطر الإداري بيتحسب من القاعدة على **نقلة حقيقية** (bol.js:437 `admin3 = _mr.admin`)،
//   والـsnapshot الصناعي لوحده مابيوصلش قيمة للطباعة. الفيكستشر بقى بيزرع نقلة حقيقية الأول.
D.db.prepare("INSERT OR REPLACE INTO operations(code,offer,cargo,tons,c_rate,s_rate,status,start_date,is_test) VALUES(?,?,?,?,?,?,?,?,1)").run('OP-AI-1','OF-AI-1','خشب',20,12000,10000,'جاري التنفيذ','2026-12-30');
const bol = B.issue({ opCode: 'OP-AI-1', snapshot: { route: { from_place: 'أ', to_place: 'ب' }, cargo: { desc: 'خشب' }, money: { client_total: 12000, supplier_total: 10000, admin3: 360 } }, isTest: true }, 'mohamed');
const full = B.get(bol.id);
const html = (k) => { try { return B.printHtml(full, k, { gate: false }) || ''; } catch (e) { return ''; } };

const internal = html('internal');
// ١ يناير ٢٠٢٧: النسبة بتتطبع جوه <span dir="ltr"> وبتظهر بس لما فيه قاعدة سعر — والمطلوب من البند
//   إن السطر يظهر على الداخلية بس. الفحص بقى على وجود السطر، والمبلغ لسه بفحص حرفي.
N.ok(internal.includes('إداري'), '١) النسخة الداخلية فيها سطر «إداري»');
N.ok(internal.includes('360'), '٢) ومبلغ الإداري ظاهر على الداخلية');
for (const k of ['client', 'carrier', 'agent', 'staff', 'receiver']) {
  const h = html(k);
  N.ok(!h.includes('إداري'), '٣) نسخة ' + k + ': مفيش سطر «إداري» خالص');
  N.ok(!h.includes('360'), '٤) نسخة ' + k + ': مبلغ الإداري مش ظاهر');
}
N.ok(/copyKey === 'internal'/.test(N.read('bol.js')), '٥) الشرط في الكود على النسخة الداخلية بس');
N.done();
