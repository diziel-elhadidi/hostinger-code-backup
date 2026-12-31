'use strict';
// ============================================================================
// test/DBOL-LINK-ORDER-TRIP.test.js — البند: DBOL-LINK-ORDER-TRIP
//   «ربط البوليصة بالطلب والنقلة — هوية واحدة من الطلب لحد الإغلاق»
//   معيار القبول: من الطلب تقدر توصل للبوليصة ومن البوليصة للطلب والنقلة،
//   والهوية واحدة من غير تكرار.
//   الاتجاه اللي كان ناقص: رد تفاصيل الطلب/النقلة ماكانش بيرجّع bol_no.
//   node test/DBOL-LINK-ORDER-TRIP.test.js
// ============================================================================
const N = require('./_named')('DBOL-LINK-ORDER-TRIP');
const D = N.boot();
const B = N.req('bol');
const P = N.req('portal');

try {
  N.ok(typeof P.bolLinkOf === 'function', '١) دالة الربط bolLinkOf موجودة ومصدّرة');

  // مفيش بوليصة ⇒ الحقول موجودة بقيمة null (الشكل ثابت، مش مفتاح ناقص)
  const none = P.bolLinkOf('OP-LNK-0');
  N.ok(none.bol_no === null && none.bol_link === null && 'bol_no' in none, '٢) نقلة من غير بوليصة ⇒ bol_no = null والشكل كامل');

  // إصدار بوليصة على نقلة ⇒ الاتجاهين شغالين
  const bol = B.issue({ opCode: 'OP-LNK-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'أسوان' }, cargo: {}, money: { client_total: 500 } }, isTest: true }, 'mohamed');
  const fwd = P.bolLinkOf('OP-LNK-1');
  N.ok(fwd.bol_no === bol.bol_no, '٣) من النقلة ⇒ رقم البوليصة', fwd.bol_no);
  N.ok(fwd.bol_version === 1 && fwd.bol_status === 'valid', '٤) ومعاها الإصدار والحالة');
  N.ok(fwd.bol_link === '/portal/bols/' + bol.bol_no, '٥) ولينك البوليصة جاهز', fwd.bol_link);

  const back = B.getByNo(bol.bol_no);
  N.ok(back && back.op_code === 'OP-LNK-1', '٦) من البوليصة ⇒ كود النقلة');
  const ship = N.req('shipmentno').byTrip('OP-LNK-1');
  N.ok(!!ship && back.shipment_no === ship.shipment_no, '٧) البوليصة بتحمل رقم شحنتها الموحّد', back && back.shipment_no);
  N.ok(back && back.op_code === 'OP-LNK-1' && back.bol_no === fwd.bol_no, '٨) الهوية واحدة: نفس الرقم في الاتجاهين');

  // إصدار جديد على نفس النقلة: نفس الهوية، أحدث إصدار
  const bol2 = B.bumpVersion(bol.id, { snapshot: { route: {}, cargo: { desc: 'تعديل' }, money: { client_total: 500 } }, changeNote: 'تعديل' }, 'mohamed');
  const fwd2 = P.bolLinkOf('OP-LNK-1');
  N.ok(fwd2.bol_no === bol.bol_no && fwd2.bol_version === 2, '٩) بعد التعديل: نفس رقم البوليصة وأحدث إصدار', JSON.stringify(fwd2));
  N.ok(bol2.version === 2 && B.getByNo(bol.bol_no).op_code === 'OP-LNK-1', '١٠) مفيش تكرار هوية — بوليصة واحدة لكل نقلة');

  // الكود: الاتنين (النقلة وأبناء الطلب) بيستخدموا نفس الدالة
  const SRC = N.read('portal.js');
  const uses = (SRC.match(/Object\.assign\((s|row), bolLinkOf\(o\.code\)\)/g) || []).length;
  N.ok(uses === 2, '١١) الربط مضاف في رد النقلة وفي رد أبناء الطلب', 'عدد المواضع: ' + uses);
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
