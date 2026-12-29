'use strict';
// ============================================================================
// test/DBOL-PHASE-5-ENTERPRISE.test.js — البند: DBOL-PHASE-5-ENTERPRISE
//   «المرحلة ٥ — التطوير المؤسسي: تكامل ERP · API للعملاء الكبار · تقارير أداء ·
//    أرشفة · تحليلات»
//   معيار القبول: عميل كبير بيقدر يسحب بياناته بالـAPI، والتقارير بتطلع من نفس مصدر
//   الحقيقة، والأرشفة مابتضيّعش إصدارات البوليصة.
//   node test/DBOL-PHASE-5-ENTERPRISE.test.js
// ============================================================================
const N = require('./_named')('DBOL-PHASE-5-ENTERPRISE');
const D = N.boot();
const B = N.req('bol');
const E = N.req('dbol');
const db = D.db;

try {
  // عميل كبير: عرض (offer) بنقلتين
  db.prepare('INSERT INTO offers(code,client,status,is_test) VALUES(?,?,?,?)').run('OF-P5', 'CL-BIG', 'تم الاتفاق', 0);
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,status,is_test) VALUES(?,?,?,?,?,?)").run('OP-P5-1', 'OF-P5', 'TRK-P5', 'حديد', 'في الطريق', 0);
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,status,is_test) VALUES(?,?,?,?,?,?)").run('OP-P5-2', 'OF-P5', 'TRK-P5', 'حديد', 'تم التسليم', 0);
  const b1 = B.issue({ opCode: 'OP-P5-1', snapshot: { route: {}, cargo: { desc: 'حديد' }, money: { client_total: 4000 } }, isTest: true }, 'mohamed');
  const b2 = B.issue({ opCode: 'OP-P5-2', snapshot: { route: {}, cargo: { desc: 'حديد' }, money: { client_total: 6000 } }, isTest: true }, 'mohamed');

  // ── API للعميل: بياناته هو بس، من نفس المصادر ───────────────────────────
  let noClient = null;
  try { E.apiExport('', {}); } catch (e) { noClient = e; }
  N.ok(noClient && noClient.message === 'CLIENT_REQUIRED', '١) من غير كود عميل ⇒ مرفوض');
  const api = E.apiExport('cl-big', {});
  N.ok(api.client === 'CL-BIG', '٢) كود العميل بيتطبع بحروف كبيرة');
  N.ok(api.count === 2, '٣) العميل سحب نقلتيه', String(api.count));
  const nos = api.shipments.map((s) => s.bol_no).filter(Boolean);
  N.ok(nos.includes(b1.bol_no) && nos.includes(b2.bol_no), '٤) البوالص الصادرة على نقلاته موجودة في السحب');
  N.ok(api.shipments.every((s) => s.shipment_no && /^SHP-/.test(s.shipment_no)), '٥) كل شحنة بمعرّفها الموحّد (SHP)');
  N.ok(!!api.generated_at, '٦) السحب مختوم بوقت التوليد');
  const other = E.apiExport('CL-NOBODY', {});
  N.ok(other.count === 0, '٧) عميل تاني مابيشوفش شحنات غيره');

  // ── التقارير من نفس المصدر ──────────────────────────────────────────────
  const rep = E.report('2020-01-01', '2030-12-31');
  N.ok(rep.bols_issued >= 2, '٨) التقرير بيعدّ البوالص الصادرة من جدول البوالص نفسه', String(rep.bols_issued));
  N.ok(rep.shipments >= 2, '٩) عدد الشحنات من جدول الشحنات');
  N.ok(rep.delivered >= 1, '١٠) المسلّمة بتتحسب من حالة النقلة');
  const repEmpty = E.report('1990-01-01', '1990-12-31');
  N.ok(repEmpty.bols_issued === 0, '١١) فترة من غير بوالص ⇒ صفر (مش رقم مخترع)');

  // ── الأرشفة مابتضيّعش الإصدارات ─────────────────────────────────────────
  B.bumpVersion(b1.id, { snapshot: { route: {}, cargo: { desc: 'حديد', tons: 21 }, money: { client_total: 4000 } }, changeNote: 'تعديل' }, 'ops');
  const before = B.getByNo(b1.bol_no).version_log.length;
  const arch = E.archive(b1.bol_no, 'admin');
  N.ok(arch.versions_preserved === before && before === 2, '١٢) الأرشفة سجّلت عدد الإصدارات', String(arch.versions_preserved));
  const after = B.getByNo(b1.bol_no);
  N.ok(after.version_log.length === 2, '١٣) بعد الأرشفة الإصدارين لسه موجودين ومقروئين');
  N.ok(after.version_log.every((v) => v.readable), '١٤) كل إصدار لسه بلقطته بعد الأرشفة');

  // ── الأرشفة بتتقفل الشحنة ───────────────────────────────────────────────
  const ship = N.req('shipmentno').byTrip('OP-P5-1');
  N.ok(ship && ship.status === 'closed', '١٥) الشحنة اتقفلت بعد الأرشفة');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
