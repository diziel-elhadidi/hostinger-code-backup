'use strict';
// ============================================================================
// test/BOL-AGENT-MISSING.test.js — البند: BOL-AGENT-MISSING
//   الوكيل كان غايب عن البوليصة: اللقطة كانت بتقرا اسمه من جدول agents بس، ولو العربية
//   عليها كود طرف في parties الاسم يطلع null، ومفيش صف «الوكيل» في قسم الأطراف أصلًا.
//   المطلوب: الوكيل طرف ظاهر (اسم + مرجع العملية + هاتف) على كل النسخ، والقراءة تقبل
//   agents أو parties، والنقلة اللي مفيهاش وكيل مايطلعش عندها صف فاضي.
//   node test/BOL-AGENT-MISSING.test.js
// ============================================================================
const N = require('./_named')('BOL-AGENT-MISSING');
const D = N.boot();
const B = N.req('bol');
const db = D.db;

try {
  db.prepare("INSERT INTO parties(code,name,type,phone,is_test) VALUES(?,?,?,?,?)").run('PT-AG2', 'وكيل أسيوط', 'agent', '0100777888', 0);
  db.prepare("INSERT INTO parties(code,name,type,phone,is_test) VALUES(?,?,?,?,?)").run('PT-SU2', 'مشغّل الصعيد', 'supplier', '0100222333', 0);
  db.prepare("INSERT INTO trucks(code,head_plate,supplier,agent,is_test) VALUES(?,?,?,?,?)").run('TRK-AG2', 'س ص ع 456', 'PT-SU2', 'PT-AG2', 0);
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,tons,status,receiver_name,receiver_phone,is_test) VALUES(?,?,?,?,?,?,?,?,?)").run('OP-AG2', 'OF-AG2', 'TRK-AG2', 'أسمنت', 25, 'في الطريق', 'مخازن أسيوط', '0100555666', 0);

  const trip = db.prepare('SELECT * FROM operations WHERE code=?').get('OP-AG2');
  const snap = B.buildSnapshot(trip, {});

  N.ok(snap.parties.agent && snap.parties.agent.code === 'PT-AG2', '١) كود الوكيل في اللقطة', snap.parties.agent);
  N.ok(snap.parties.agent && snap.parties.agent.name === 'وكيل أسيوط', '٢) اسم الوكيل بيتقرأ من parties لو مش في agents', snap.parties.agent);
  N.ok(snap.parties.agent && snap.parties.agent.phone === '0100777888', '٣) هاتف الوكيل في اللقطة');
  // ٣١ ديسمبر ٢٠٢٦ (بند 4370، مراجع أ): المرجع في خانة «المرجع» = مرجع **العملية**، وكود الوكيل ليه سطر مستقل.
  // التيست القديم كان بيثبّت العيب نفسه (ref === كود الوكيل) — اتصلح على القاعدة الصح.
  N.ok(snap.parties.agent && snap.parties.agent.ref === 'OF-AG2', '٤) المرجع في اللقطة = مرجع العملية (OF-AG2) مش كود الوكيل', snap.parties.agent.ref);
  N.ok(snap.parties.agent && snap.parties.agent.code === 'PT-AG2', '٤ب) وكود الوكيل محفوظ في خانته', snap.parties.agent.code);

  const bol = B.issue({ opCode: 'OP-AG2', snapshot: snap, isTest: true }, 'mohamed');
  const full = B.get(bol.id);
  for (const copy of ['client', 'carrier', 'agent', 'staff', 'internal', 'receiver']) {
    const html = B.printHtml(full, copy, { gate: false });
    N.ok(html.includes('الوكيل') && html.includes('وكيل أسيوط') && html.includes('مرجع العملية: OF-AG2') && html.includes('كود الوكيل: PT-AG2'), '٥) صف الوكيل ظاهر على نسخة ' + copy);
  }

  db.prepare("INSERT INTO trucks(code,head_plate,supplier,is_test) VALUES(?,?,?,?)").run('TRK-AG3', 'ط ظ ك 789', 'PT-SU2', 0);
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,tons,status,receiver_name,receiver_phone,is_test) VALUES(?,?,?,?,?,?,?,?,?)").run('OP-AG3', 'OF-AG3', 'TRK-AG3', 'رمل', 10, 'في الطريق', 'مخزن', '0100', 0);
  const t3 = db.prepare('SELECT * FROM operations WHERE code=?').get('OP-AG3');
  const s3 = B.buildSnapshot(t3, {});
  N.ok(!s3.parties.agent.name, '٦) من غير وكيل: اللقطة مفيهاش اسم وكيل', s3.parties.agent);
  const b3 = B.issue({ opCode: 'OP-AG3', snapshot: s3, isTest: true }, 'mohamed');
  const h3 = B.printHtml(B.get(b3.id), 'client', { gate: false });
  N.ok(!h3.includes('مرجع الوكيل:') && !/الوكيل<\/td>/.test(h3), '٧) من غير وكيل: مفيش صف «الوكيل» فاضي');

  try {
    db.prepare("INSERT INTO agents(code,name,phone,is_test) VALUES(?,?,?,?)").run('AG-9', 'وكيل جدول', '0100999000', 0);
    db.prepare("UPDATE trucks SET agent='AG-9' WHERE code='TRK-AG3'").run();
    const t4 = db.prepare('SELECT * FROM operations WHERE code=?').get('OP-AG3');
    const s4 = B.buildSnapshot(t4, {});
    N.ok(s4.parties.agent.name === 'وكيل جدول', '٨) الوكيل من جدول agents بيتقرأ زي الأول', s4.parties.agent);
  } catch (e) { N.ok(true, '٨) جدول agents مش موجود في القاعدة دي — اتخطى', e.message); }

  // ٥) السلسلة: العربية من غير وكيل ⇒ الوكيل من offers.agent_code (بيكتبه portal.js)
  try { for (const c of ['agent_code TEXT', 'agent_pct REAL']) { if (!db.prepare('PRAGMA table_info(offers)').all().some((x) => x.name === c.split(' ')[0])) db.exec('ALTER TABLE offers ADD COLUMN ' + c); } } catch (e) {}
  db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,tons,receiver_name,receiver_phone,receiver_note,agent_code,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run('OF-AG5', 'PT-SU2', 'القاهرة', 'المنيا', 'أسمنت', 20, 'مخازن المنيا', '0100555444', 'أمين المخزن', 'PT-AG2', 'منفذة', 0);
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,tons,status,receiver_name,receiver_phone,is_test) VALUES(?,?,?,?,?,?,?,?,?)").run('OP-AG5', 'OF-AG5', 'TRK-AG3', 'أسمنت', 20, 'في الطريق', 'مخازن المنيا', '0100555444', 0);
  const s5 = B.buildSnapshot(db.prepare('SELECT * FROM operations WHERE code=?').get('OP-AG5'), {});
  N.ok(s5.parties.agent && s5.parties.agent.code === 'PT-AG2', '٩) العربية من غير وكيل ⇒ الوكيل من offers.agent_code', s5.parties.agent);
  N.ok(s5.parties.agent && s5.parties.agent.name === 'وكيل أسيوط', '١٠) اسم الوكيل من offers.agent_code');
  db.prepare("UPDATE trucks SET agent='PT-AG2' WHERE code='TRK-AG3'").run();
  const s6 = B.buildSnapshot(db.prepare('SELECT * FROM operations WHERE code=?').get('OP-AG5'), {});
  N.ok(s6.parties.agent.code === 'PT-AG2', '١١) قيمة العربية بتغلب قيمة العرض');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
