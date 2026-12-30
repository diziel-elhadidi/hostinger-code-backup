'use strict';
// ============================================================================
// test/BOL-RECEIVER-FIELDS-EMPTY.test.js — البند: BOL-RECEIVER-FIELDS-EMPTY
//   بوليصة حقيقية طلعت وحقول المستلم فيها فاضية («—»): اللقطة اتصدرت من غير
//   parties.receiver، والبيانات موجودة على النقلة (receiver_name/phone/contact/address).
//   المطلوب: وقت الطباعة اللقطة تتكمّل من النقلة — من غير ما يتغيّر صف البوليصة —
//   ونسخة المستلم واللينك العام يورّوا البيانات الصح، واللي مفيش عليه بيانات يفضل «—».
//   node test/BOL-RECEIVER-FIELDS-EMPTY.test.js
// ============================================================================
const N = require('./_named')('BOL-RECEIVER-FIELDS-EMPTY');
const D = N.boot();
const B = N.req('bol');
const R = N.req('bolrecv');
const db = D.db;

try {
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,tons,status,receiver_name,receiver_phone,receiver_contact,receiver_address,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run('OP-RF1', 'OF-RF1', 'TRK-RF1', 'حديد', 20, 'في الطريق', 'مخازن قنا', '0100444555', 'أمين المخزن', 'قنا — المنطقة الصناعية', 0);

  // بوليصة «قديمة»: اللقطة فيها parties.receiver فاضي زي اللي اتصدرت قبل الحارس
  const oldSnap = {
    route: { from_place: 'القاهرة', to_place: 'قنا' },
    cargo: { desc: 'حديد', tons: 20 },
    truck: { plate: 'TRK-RF1', driver: { name: 'سيد', license_no: 'LIC-1' } },
    parties: { receiver: {}, shipper: { name: 'شركة العميل' } },
    money: { client_total: 30000, supplier_total: 26000 },
  };
  const bol = B.issue({ opCode: 'OP-RF1', snapshot: oldSnap, isTest: true }, 'mohamed');
  const full = B.get(bol.id);

  // ١) صف البوليصة نفسه ما اتغيّرش
  const stored = typeof full.snapshot === 'string' ? JSON.parse(full.snapshot) : full.snapshot;
  N.ok(!stored.parties.receiver.name, '١) صف البوليصة في القاعدة زي ما هو (مفيش كتابة)', stored.parties.receiver);

  // ٢) الطباعة بتكمّل من النقلة
  for (const copy of ['client', 'carrier', 'receiver', 'internal']) {
    const html = B.printHtml(full, copy, { gate: false });
    N.ok(html.includes('مخازن قنا'), '٢) اسم المستلم ظاهر على نسخة ' + copy);
    N.ok(html.includes('0100444555'), '٣) هاتف المستلم ظاهر على نسخة ' + copy);
    N.ok(html.includes('أمين المخزن'), '٤) المسؤول ظاهر على نسخة ' + copy);
  }
  const h = B.printHtml(full, 'receiver', { gate: false });
  N.ok(h.includes('قنا — المنطقة الصناعية'), '٥) عنوان المستلم ظاهر على نسخة المستلم');

  // ٣) اللينك العام للمستلم بيورّي نفس البيانات
  const link = R.create(bol.bol_no, 'ops.user');
  const pg = R.page(link.token, { headers: { 'user-agent': 't' }, socket: {} });
  N.ok(pg.status === 200 && pg.html.includes('مخازن قنا') && pg.html.includes('0100444555'), '٦) صفحة اللينك العام فيها بيانات المستلم');

  // ٤) النقلة اللي مفيهاش مستلم ولا اللقطة: «—» من غير كسر
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,tons,status,is_test) VALUES(?,?,?,?,?,?,?)").run('OP-RF2', 'OF-RF2', 'TRK-RF2', 'رمل', 5, 'في الطريق', 0);
  const bol2 = B.issue({ opCode: 'OP-RF2', snapshot: { route: { from_place: 'أ', to_place: 'ب' }, cargo: { desc: 'رمل' }, truck: { plate: 'X' }, parties: { receiver: {} }, money: { client_total: 1 } }, isTest: true }, 'mohamed');
  let html2 = '';
  try { html2 = B.printHtml(B.get(bol2.id), 'receiver', { gate: false }); } catch (e) { html2 = ''; }
  N.ok(html2.length > 5000, '٧) بوليصة من غير مستلم خالص بتطبع من غير كسر');
  N.ok(!html2.includes('undefined') && !html2.includes('null'), '٨) مفيش undefined/null على الورقة');

  // ٥) اللقطة الأصلية في التخزين لسه من غير مستلم بعد كل الطباعة
  const again = B.get(bol.id);
  const stored2 = typeof again.snapshot === 'string' ? JSON.parse(again.snapshot) : again.snapshot;
  N.ok(!stored2.parties.receiver.name, '٩) الطباعة ماكتبتش على البوليصة (لقطة التخزين لسه فاضية)');

  // ٦) المصدر الحقيقي: البيانات على العرض مش على العملية (أعمدة operations.receiver_* مفيش كود بيكتب فيها)
  db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,tons,receiver_name,receiver_phone,receiver_note,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run('OF-RF9', 'PT-X', 'القاهرة', 'المنيا', 'أسمنت', 20, 'مخازن المنيا', '0100555444', 'أمين المخزن — يارا', 'منفذة', 0);
  try { db.prepare('ALTER TABLE offers ADD COLUMN receiver_address TEXT').run(); } catch (e) {}
  try { db.prepare("UPDATE offers SET receiver_address=? WHERE code='OF-RF9'").run('المنيا — المنطقة الصناعية'); } catch (e) {}
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,tons,status,is_test) VALUES(?,?,?,?,?,?,?)").run('OP-RF9', 'OF-RF9', 'TRK-RF9', 'أسمنت', 20, 'في الطريق', 0);
  const s9 = B.buildSnapshot(db.prepare('SELECT * FROM operations WHERE code=?').get('OP-RF9'), {});
  N.ok(s9.parties.receiver.name === 'مخازن المنيا', '١٠) الاسم من العرض لما العملية فاضية', s9.parties.receiver);
  N.ok(s9.parties.receiver.phone === '0100555444', '١١) الهاتف من العرض');
  N.ok(s9.parties.receiver.contact === 'أمين المخزن — يارا', '١٢) ملاحظة المستلم على العرض بتروح خانة المسؤول', s9.parties.receiver.contact);
  N.ok(s9.parties.receiver.address === 'المنيا — المنطقة الصناعية', '١٣) عنوان المستلم من حقل العرض الجديد', s9.parties.receiver.address);

  // ٧) البوابة بقت تعدّي: البوليصة بتتصدر والورقة فيها المستلم
  let issued = null;
  try { issued = B.issue({ opCode: 'OP-RF9', snapshot: s9, isTest: true }, 'm'); } catch (e) { issued = null; }
  N.ok(!!issued, '١٤) الإصدار بيعدي لما المستلم جاي من العرض');
  if (issued) {
    const hh = B.printHtml(B.get(issued.id), 'receiver', { gate: false });
    N.ok(hh.includes('مخازن المنيا') && hh.includes('0100555444') && hh.includes('أمين المخزن — يارا'), '١٥) الورقة فيها بيانات المستلم من العرض');
  }

  // ٨) أولوية قيمة العملية لو موجودة
  db.prepare("UPDATE operations SET receiver_name='مخزن العملية', receiver_phone='0100999888' WHERE code='OP-RF9'").run();
  const s10 = B.buildSnapshot(db.prepare('SELECT * FROM operations WHERE code=?').get('OP-RF9'), {});
  N.ok(s10.parties.receiver.name === 'مخزن العملية' && s10.parties.receiver.phone === '0100999888', '١٦) قيمة العملية بتغلب قيمة العرض');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
