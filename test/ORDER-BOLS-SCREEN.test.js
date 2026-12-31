'use strict';
// ============================================================================
// test/ORDER-BOLS-SCREEN.test.js — البند: ORDER-BOLS-SCREEN
//   «شاشة الطلب بكل بوالصه — الطلب رقم واحد جوّاه نقلة أو أكتر، وكل نقلة ليها بوليصة
//    واحدة؛ الشاشة تعرض أرقام البوالص وحالة كل واحدة، وحالة الطلب تتجمّع منهم»
//   node test/ORDER-BOLS-SCREEN.test.js
// ============================================================================
const N = require('./_named')('ORDER-BOLS-SCREEN');
const D = N.boot();
const B = N.req('bol');
const P = N.req('portal');

const ctx = (ops) => ({ R: { operations: ops } });
const issueOn = (op) => B.issue({ opCode: op, snapshot: { route: {}, cargo: {}, money: { client_total: 100 } }, isTest: true }, 'mohamed');

try {
  N.ok(typeof P.orderBols === 'function', '١) دالة تجميع بوالص الطلب موجودة ومصدّرة');

  // طلب من غير نقلات
  const empty = P.orderBols({ code: 'OF-0' }, ctx([]));
  N.ok(empty.count === 0 && empty.state === 'none', '٢) طلب من غير نقلات ⇒ مفيش بوالص');

  // طلب بنقلة واحدة ليها بوليصة
  const b1 = issueOn('OP-OB-1');
  const one = P.orderBols({ code: 'OF-1' }, ctx([{ code: 'OP-OB-1', offer: 'OF-1', status: 'جاري التنفيذ' }]));
  N.ok(one.count === 1 && one.items[0].bol_no === b1.bol_no, '٣) النقلة الواحدة ⇒ رقم بوليصة واحد ظاهر', JSON.stringify(one.items[0]));
  N.ok(one.items[0].link === '/portal/bols/' + b1.bol_no, '٤) ولينك البوليصة لكل صف');
  N.ok(one.state === 'all_valid', '٥) نقلة واحدة ببوليصة ⇒ الحالة المجمّعة all_valid');

  // طلب بتلات نقلات: واحدة بوليصة، واحدة من غير، واحدة ملغاة
  const b2 = issueOn('OP-OB-2');
  const three = P.orderBols({ code: 'OF-3' }, ctx([
    { code: 'OP-OB-1', offer: 'OF-3', status: 'جاري التنفيذ' },
    { code: 'OP-OB-2', offer: 'OF-3', status: 'في الطريق' },
    { code: 'OP-OB-3', offer: 'OF-3', status: 'جاري التنفيذ' },
    { code: 'OP-OB-9', offer: 'OF-3', status: 'ملغاة' },
  ]));
  N.ok(three.count === 4, '٦) الطلب فيه ٤ صفوف نقلات');
  N.ok(three.items.filter((x) => x.bol_no).length === 2, '٧) اتنين منهم ليهم بوالص بأرقامهم');
  N.ok(three.missing === 1, '٨) النقلة اللي من غير بوليصة بتتحسب ناقصة');
  N.ok(three.state === 'partial', '٩) الحالة المجمّعة partial لما بعض النقلات بس ليها بوليصة', three.state_ar);

  // كل النقلات ليها بوالص
  issueOn('OP-OB-3');
  const all = P.orderBols({ code: 'OF-3' }, ctx([
    { code: 'OP-OB-1', offer: 'OF-3', status: 'جاري التنفيذ' },
    { code: 'OP-OB-2', offer: 'OF-3', status: 'في الطريق' },
    { code: 'OP-OB-3', offer: 'OF-3', status: 'جاري التنفيذ' },
  ]));
  N.ok(all.state === 'all_valid' && all.missing === 0, '١٠) كل النقلات ليها بوالص ⇒ all_valid');

  // بوليصة واحدة لكل نقلة — التعديل مش بيزوّد بوليصة تانية
  B.bumpVersion(b2.id, { snapshot: { route: {}, cargo: {}, money: { client_total: 100 } }, changeNote: 'تعديل' }, 'mohamed');
  const after = P.orderBols({ code: 'OF-3' }, ctx([{ code: 'OP-OB-2', offer: 'OF-3', status: 'في الطريق' }]));
  N.ok(after.count === 1 && after.items[0].bol_no === b2.bol_no && after.items[0].bol_version === 2, '١١) بوليصة واحدة للنقلة — التعديل بيزوّد إصدار مش بوليصة', JSON.stringify(after.items[0]));

  // الربط في رد الطلب
  const SRC = N.read('portal.js');
  N.ok(/r\.bols = orderBols\(f, c\)/.test(SRC), '١٢) رد تفاصيل الطلب فيه bols');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
