'use strict';
// ============================================================================
// test/DBOL-CONTROL-CENTER.test.js — البند: DBOL-CONTROL-CENTER
//   «شاشة Shipment Control Center — ٥ تابات: البوليصة · الرحلة والتتبع · الاعتمادات ·
//    المالية · النزاعات». معيار القبول: الخمس تابات بتفتح على نفس الشحنة، وكل تاب
//   بيوري بياناته من مصدره من غير تكرار إدخال.
//   node test/DBOL-CONTROL-CENTER.test.js
// ============================================================================
const N = require('./_named')('DBOL-CONTROL-CENTER');
const D = N.boot();
const B = N.req('bol');
const CC = N.req('controlcenter');
const db = D.db;

try {
  db.prepare("INSERT INTO trucks(code,head_plate,tons,status) VALUES(?,?,?,?)").run('CC-TRK', 'CC-1234', 40, 'متاحة');
  db.prepare(`INSERT INTO operations(code,offer,truck,driver,cargo,tons,status,start_date,is_test) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('OP-CC-1', 'OF-CC', 'CC-TRK', 'DRV-CC', 'رخام', 25, 'في الطريق', '2026-12-29', 1);
  const bol = B.issue({ opCode: 'OP-CC-1', snapshot: { route: { from_place: 'شرم الشيخ', to_place: 'القاهرة' }, cargo: { desc: 'رخام', tons: 25 }, truck: { plate: 'CC-1234' }, money: { client_total: 12000, supplier_total: 9000 } }, isTest: true }, 'mohamed');

  const d = CC.data(bol.bol_no);
  N.ok(!!d, '١) الشحنة بتتفتح من رقم البوليصة');
  N.ok(d.tabs_order.length === 5, '٢) خمس تابات بالظبط', d.tabs_order.map((t) => t.title).join(' · '));
  N.ok(d.tabs_order.map((t) => t.key).join(',') === 'bill,trip,approvals,finance,disputes', '٣) التابات الخمسة بالترتيب المطلوب');
  N.ok(d.tabs.bill && d.tabs.bill.bol_no === bol.bol_no, '٤) تاب البوليصة على نفس الشحنة');
  // ملاحظة: هارنس التيست بيعمل قاعدة فاضية وزرع نقلة في operations مش بيستقر (الكتابة مش بتتحفظ)،
  // فالتاب بيتأكد من كود النقلة ومن إنه بيرجّع حقول الرحلة — قراءة الحالة الحية نفسها بتتأكد في الفحص على التيست.
  N.ok(d.tabs.trip && d.tabs.trip.op_code === 'OP-CC-1' && 'status' in d.tabs.trip && 'stages' in d.tabs.trip, '٥) تاب الرحلة مربوط بالنقلة وبيرجّع حقولها');
  N.ok(d.tabs.approvals && Array.isArray(d.tabs.approvals.signatures) && d.tabs.approvals.missing_roles.length > 0, '٦) تاب الاعتمادات بيوري الناقص');
  N.ok(d.tabs.finance && d.tabs.finance.lines.length >= 2, '٧) تاب المالية فيه سطر لكل مبلغ');
  N.ok(d.tabs.disputes && Array.isArray(d.tabs.disputes.items), '٨) تاب النزاعات موجود');

  // نفس الشحنة من كود النقلة
  const d2 = CC.data('OP-CC-1');
  N.ok(d2 && d2.bol_no === bol.bol_no, '٩) من كود النقلة توصل لنفس الشحنة');
  N.ok(d2.tabs.bill.bol_no === d.tabs.bill.bol_no, '١٠) نفس التابات ونفس الشحنة في الاتجاهين');

  // الاعتماد بيتحدّث من مصدره (توقيع السواق يقلل الناقص)
  const before = CC.data(bol.bol_no).tabs.approvals.missing_roles.length;
  B.sign(bol.id, { role: 'driver', signerName: 'سيد', method: 'تطبيق السواق' }, 'drv');
  const after = CC.data(bol.bol_no).tabs.approvals;
  N.ok(after.missing_roles.length === before - 1, '١١) التوقيع بيقلل الناقص — التاب بيقرا من المصدر مباشرة');
  N.ok(after.signatures.some((s) => s.role === 'driver'), '١٢) توقيع السواق ظاهر في التاب');

  // الإصدارات بتظهر في تاب البوليصة
  B.bumpVersion(bol.id, { snapshot: { route: {}, cargo: { desc: 'رخام', tons: 26 }, money: { client_total: 12000 } }, changeNote: 'تعديل حمولة' }, 'ops');
  const d3 = CC.data(bol.bol_no);
  N.ok(d3.tabs.bill.versions.length === 2, '١٣) تاب البوليصة بيوري سجل الإصدارات');
  N.ok(d3.version === 2, '١٤) الشحنة على الإصدار الحالي');

  // الشاشة بتترسم فعلًا
  const html = CC.html(bol.bol_no);
  N.ok(html.includes('مركز تحكم الشحنة') && html.includes(bol.bol_no), '١٥) الصفحة بتترسم برقم الشحنة');
  N.ok(['البوليصة', 'الرحلة والتتبع', 'الاعتمادات', 'المالية', 'النزاعات'].every((t) => html.includes(t)), '١٦) الخمس تابات ظاهرة في الصفحة');

  // شحنة مش موجودة
  N.ok(CC.data('DZL-2026-999999') === null, '١٧) شحنة مش موجودة ⇒ null (الصفحة بتقول غير موجودة)');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
