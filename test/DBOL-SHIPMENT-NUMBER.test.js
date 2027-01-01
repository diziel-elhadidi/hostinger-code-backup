'use strict';
// ============================================================================
// test/DBOL-SHIPMENT-NUMBER.test.js — البند: DBOL-SHIPMENT-NUMBER
//   «رقم شحنة موحّد وثابت — مستقل عن رقم النقلة ورقم العقد ورقم الفاتورة،
//    ومش بيتعاد استخدامه حتى لو الشحنة اتلغت»
//   معيار القبول: رقم واحد للشحنة بيفضل نفسه من الطلب للإغلاق، ولو الشحنة اتلغت
//   الرقم مايتعادش على شحنة تانية.
//   node test/DBOL-SHIPMENT-NUMBER.test.js
// ============================================================================
const N = require('./_named')('DBOL-SHIPMENT-NUMBER');
const D = N.boot();
const SN = N.req('shipmentno');
const B = N.req('bol');
const db = D.db;

try {
  // ١) الشكل: بادئة + سنة + تسلسل ٦ أرقام، ومش رقم نقلة/عقد/فاتورة
  const a = SN.forTrip('OP-SH-1', 'mohamed', '2026-12-29T10:00:00.000Z');
  N.ok(/^SHP-2026-\d{6}$/.test(a.shipment_no), '١) الشكل SHP-سنة-تسلسل٦', a.shipment_no);
  N.ok(!/^OP-/.test(a.shipment_no) && !/^DZL-/.test(a.shipment_no) && !/^CINV|^SINV/.test(a.shipment_no), '٢) مستقل عن النقلة/البوليصة/الفاتورة');

  // ٢) الثبات: نفس النقلة ⇒ نفس الرقم مهما اتقرا
  const a2 = SN.forTrip('OP-SH-1');
  N.ok(a2.shipment_no === a.shipment_no, '٣) نفس النقلة ⇒ نفس رقم الشحنة دايمًا');
  N.ok(SN.byTrip('OP-SH-1').shipment_no === a.shipment_no, '٤) القراءة بالنقلة بترجع نفس الرقم');

  // ٣) التفرد والتسلسل
  const b = SN.forTrip('OP-SH-2', 'mohamed', '2026-12-29T10:05:00.000Z');
  const c = SN.forTrip('OP-SH-3', 'mohamed', '2026-12-29T10:06:00.000Z');
  N.ok(b.shipment_no !== a.shipment_no && c.shipment_no !== b.shipment_no, '٥) كل نقلة رقم مختلف');
  const num = (s) => Number(String(s).split('-')[2]);
  N.ok(num(b.shipment_no) === num(a.shipment_no) + 1 && num(c.shipment_no) === num(b.shipment_no) + 1, '٦) التسلسل متزايد بواحد');

  // ٤) الإلغاء مش بيفكّ الرقم ومابيتوزّعش على شحنة تانية
  const cxl = SN.cancel('OP-SH-2', 'mohamed', '2026-12-29T10:10:00.000Z');
  N.ok(cxl && cxl.status === 'canceled', '٧) الإلغاء بيعلّم الشحنة canceled');
  N.ok(SN.byTrip('OP-SH-2').shipment_no === b.shipment_no, '٨) رقم الشحنة الملغية لسه محفوظ ومربوط بنقلتها');
  const d = SN.forTrip('OP-SH-4', 'mohamed', '2026-12-29T10:11:00.000Z');
  N.ok(d.shipment_no !== b.shipment_no, '٩) الرقم الملغي مااتعادش على شحنة تانية');
  N.ok(num(d.shipment_no) === num(c.shipment_no) + 1, '١٠) التسلسل كمّل بعد الملغي (مفيش رجوع لورا)');
  const all = db.prepare('SELECT shipment_no FROM shipments').all().map((r) => r.shipment_no);
  N.ok(new Set(all).size === all.length, '١١) مفيش رقم مكرر في قاعدة البيانات');

  // ٥) مربوط بالبوليصة: الإصدار بيكتب رقم الشحنة على البوليصة
  const bol = B.issue({ opCode: 'OP-SH-5', snapshot: { route: {}, cargo: {}, money: { client_total: 100 } }, isTest: true }, 'mohamed');
  const s5 = SN.byTrip('OP-SH-5');
  N.ok(!!s5 && s5.bol_no === bol.bol_no, '١٢) البوليصة المرتبطة بالنقلة مربوطة بالشحنة');
  const bolRec = B.get(bol.id);
  N.ok(bolRec && bolRec.shipment_no === s5.shipment_no, '١٣) رقم الشحنة مكتوب على سجل البوليصة');
  N.ok(SN.get(s5.shipment_no).op_code === 'OP-SH-5', '١٤) من رقم الشحنة ترجع للنقلة');

  // ٦) مفيش حذف/إعادة استخدام في الكود
  const SRC = N.read('shipmentno.js');
  N.ok(!/DELETE\s+FROM\s+shipments/i.test(SRC) && !/last=last-1/.test(SRC), '١٥) مفيش حذف شحنة ولا رجوع للتسلسل');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
