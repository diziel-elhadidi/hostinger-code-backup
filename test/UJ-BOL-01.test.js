'use strict';
// ============================================================================
// test/UJ-BOL-01.test.js — البند: UJ-BOL-01 (البوليصة ناقصة ٤ بنود من ٨)
//   الـ٨ عناصر اللي لازم تبقى على أي بوليصة مطبوعة:
//   ١) الأطراف: الشاحن · المستلم · الوسيط · الجهة المشغّلة · الوكيل
//   ٢) المسار والأوقات
//   ٣) الشحنة (النوع/العدد/الوزن) + التصاريح
//   ٤) العربية والسائق + هاتف السائق
//   ٥) التأمين والمسؤولية
//   ٦) تسليم البضاعة
//   ٧) الأجرة
//   ٨) التوقيعات + إقرار التضامن + الشروط
//   والـ٤ الناقصة اللي اتصلحت: الوكيل · التصاريح · هاتف السائق · بيانات الوسيط الضريبية.
//   node test/UJ-BOL-01.test.js
// ============================================================================
const N = require('./_named')('UJ-BOL-01');
const D = N.boot();
const B = N.req('bol');
const db = D.db;

try {
  db.prepare("INSERT INTO parties(code,name,type,phone,is_test) VALUES(?,?,?,?,?)").run('PT-U1', 'وكيل القاهرة', 'agent', '0100777888', 0);
  db.prepare("INSERT INTO parties(code,name,type,phone,is_test) VALUES(?,?,?,?,?)").run('PT-U2', 'مشغّل النيل', 'supplier', '0100222333', 0);
  db.prepare("INSERT INTO trucks(code,head_plate,supplier,agent,is_test) VALUES(?,?,?,?,?)").run('TRK-U1', 'س ص ع 456', 'PT-U2', 'PT-U1', 0);
  db.prepare("INSERT INTO drivers(code,name,phone,license_no,is_test) VALUES(?,?,?,?,?)").run('DRV-U1', 'سيد السائق', '0100111222', 'LIC-77', 0);
  db.prepare("INSERT INTO operations(code,offer,truck,driver,cargo,tons,status,receiver_name,receiver_phone,receiver_contact,receiver_address,company_permit,contractor_permit,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run('OP-U1', 'OF-U1', 'TRK-U1', 'DRV-U1', 'حديد تسليح', 20, 'في الطريق', 'مخازن الصعيد', '0100444555', 'أمين المخزن', 'أسيوط', 'PRM-778', 'PRM-C-99', 0);

  const snap = B.buildSnapshot(db.prepare('SELECT * FROM operations WHERE code=?').get('OP-U1'), {});
  snap.cargo.container = { no: 'MSKU1234567', type: '40 قدم', weight: 28000 };
  snap.cargo.intl = { country: 'تركيا', customs_port: 'الإسكندرية', bearer: 'العميل' };
  snap.parties.broker = Object.assign({}, snap.parties.broker, { tax_no: 'TAX-555', commercial_reg: 'CR-777' });
  snap.money = Object.assign({}, snap.money, { client_total: 23108.26, client_base: 19680, transport_value: 19680, admin3: 590.4, vat_registered: true, vat_rate: 0.14, vat_recorded: 2837.86, supplier_total: 18000 });
  const bol = B.issue({ opCode: 'OP-U1', snapshot: snap, isTest: true }, 'm');
  const html = B.printHtml(B.get(bol.id), 'client', { gate: false });

  // ١..٨ — العناصر الثمانية
  const els = [
    ['الأطراف: الشاحن', /الشاحن/],
    ['الأطراف: المستلم', /المستلم/],
    ['الأطراف: الوسيط', /الوسيط/],
    ['الأطراف: الجهة المشغّلة', /الجهة المشغّلة/],
    ['الأطراف: الوكيل', /الوكيل/],
    ['المسار والأوقات', /المسار والأوقات/],
    ['الشحنة', /الشحنة/],
    ['العربية والسائق', /العربية والسائق/],
    ['التأمين والمسؤولية', /التأمين والمسؤولية/],
    ['تسليم البضاعة', /تسليم البضاعة/],
    ['الأجرة', /الأجرة/],
    ['التوقيعات', /التوقيعات الإلكترونية/],
    ['إقرار التضامن', /إقرار التضامن/],
    ['الشروط', /الشروط/],
  ];
  let i = 0;
  for (const [label, re] of els) { i++; N.ok(re.test(html), String(i) + ') عنصر موجود: ' + label); }

  // الأربعة اللي كانت ناقصة — بالقيمة مش بالعنوان
  N.ok(html.includes('وكيل القاهرة'), '١٥) الوكيل باسمه على البوليصة');
  N.ok(html.includes('مرجع الوكيل'), '١٦) مرجع الوكيل مطبوع');
  N.ok(html.includes('تصريح الشركة') && html.includes('PRM-778'), '١٧) تصريح الشركة مطبوع');
  N.ok(html.includes('تصريح المقاول') && html.includes('PRM-C-99'), '١٨) تصريح المقاول مطبوع');
  N.ok(html.includes('0100111222'), '١٩) هاتف السائق مطبوع');
  N.ok(html.includes('TAX-555') && html.includes('CR-777'), '٢٠) الرقم الضريبي والسجل التجاري للوسيط مطبوعين');
  N.ok(html.includes('MSKU1234567') && html.includes('تركيا') && html.includes('الإسكندرية'), '٢١) الحاوية والبلد والمنفذ الجمركي مطبوعين');
  N.ok(html.includes('مخازن الصعيد') && html.includes('0100444555'), '٢٢) بيانات المستلم مطبوعة');
  N.ok(!/undefined|null/.test(html), '٢٣) مفيش undefined/null على الورقة');

  // نفس العناصر على النسخ التانية (الوكيل والتصاريح مش حصريين لنسخة)
  for (const k of ['carrier', 'agent', 'staff', 'internal', 'receiver']) {
    const h = B.printHtml(B.get(bol.id), k, { gate: false });
    N.ok(h.includes('وكيل القاهرة') && h.includes('PRM-778') && h.includes('0100111222'), '٢٤) العناصر الأربعة ظاهرة على نسخة ' + k);
  }
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
