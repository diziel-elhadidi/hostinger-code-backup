'use strict';
// ============================================================================
// test/DBOL-PHASE-4-FINANCE-DISPUTES.test.js — البند: DBOL-PHASE-4-FINANCE-DISPUTES
//   «المرحلة ٤ — المالية والنزاعات: ربط المدفوعات · احتساب العمولات · التسويات ·
//    فتح نزاعات وإدارة الأدلة»
//   معيار القبول: كل مبلغ على الشحنة له سطر، والعمولة والتسوية محسوبين من مصدر واحد،
//   والنزاع بيتفتح بدليل مرفق.
//   node test/DBOL-PHASE-4-FINANCE-DISPUTES.test.js
// ============================================================================
const N = require('./_named')('DBOL-PHASE-4-FINANCE-DISPUTES');
const D = N.boot();
const B = N.req('bol');
const F = N.req('dbol');
const db = D.db;

try {
  // نقلة حقيقية (is_test=0) عشان تبان لمصادر المالية
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,status,commission,is_test) VALUES(?,?,?,?,?,?,?)")
    .run('OP-P4-1', 'OF-P4', 'TRK-P4', 'رخام', 'في الطريق', 700, 0);
  const bol = B.issue({ opCode: 'OP-P4-1', snapshot: { route: { from_place: 'الجيزة', to_place: 'السويس' }, cargo: { desc: 'رخام', tons: 22 }, truck: { plate: 'TRK-P4' }, money: { client_total: 10000, supplier_total: 9000 } }, isTest: true }, 'mohamed');

  // ── سطر لكل مبلغ ────────────────────────────────────────────────────────
  const f = F.finance(bol.bol_no);
  N.ok(!!f, '١) المالية بتتفتح من رقم البوليصة');
  const labels = f.lines.map((l) => l.label);
  N.ok(labels.includes('إجمالي العميل') && labels.includes('إجمالي المورد'), '٢) سطر للعميل وسطر للمورد');
  N.ok(labels.includes('عمولة ديزل'), '٣) سطر العمولة من مصدرها (النقلة)', JSON.stringify(labels));
  N.ok(f.lines.every((l) => l.amount != null && typeof l.amount === 'number'), '٤) كل سطر بمبلغ رقمي');
  N.ok(f.commission === 700, '٥) العمولة من مصدر واحد (operations.commission)', String(f.commission));
  N.ok(f.net === 1000, '٦) الصافي = إجمالي العميل − إجمالي المورد', String(f.net));

  // ── التسوية ─────────────────────────────────────────────────────────────
  let badAmt = null;
  try { F.settle(bol.bol_no, { amount: 0 }, 'acc'); } catch (e) { badAmt = e; }
  N.ok(badAmt && badAmt.message === 'BAD_AMOUNT', '٧) تسوية بمبلغ صفر ⇒ مرفوضة');
  const st = F.settle(bol.bol_no, { amount: 1000, currency: 'EGP' }, 'acc');
  N.ok(/^STL-/.test(st.settlement) && st.amount === 1000, '٨) التسوية اتسجلت بكود ومبلغ');
  const f2 = F.finance(bol.bol_no);
  N.ok(f2.settlements.some((s) => s.code === st.settlement), '٩) التسوية ظاهرة في مالية الشحنة');

  // ── النزاعات: دليل إجباري ───────────────────────────────────────────────
  let noEv = null;
  try { F.openDispute(bol.bol_no, { note: 'نقص ٢ طن' }, 'ops'); } catch (e) { noEv = e; }
  N.ok(noEv && noEv.message === 'DISPUTE_EVIDENCE_REQUIRED', '١٠) نزاع من غير دليل ⇒ مرفوض');
  let noNote = null;
  try { F.openDispute(bol.bol_no, { evidence_id: 1 }, 'ops'); } catch (e) { noNote = e; }
  N.ok(noNote && noNote.message === 'DISPUTE_NOTE_REQUIRED', '١١) نزاع من غير وصف ⇒ مرفوض');

  const d = F.openDispute(bol.bol_no, { kind: 'نقص كمية', note: 'نقص ٢ طن عند التسليم', amount: 500, evidence: { name: 'محضر-نقص.pdf', mime: 'application/pdf', size: 2000 } }, 'ops');
  N.ok(d.id > 0 && d.evidence_id > 0, '١٢) النزاع اتفتح ومعاه دليل مرفق');
  const list = F.disputes(bol.bol_no);
  N.ok(list.open === 1 && list.items[0].status === 'مفتوح', '١٣) النزاع ظاهر كمفتوح على الشحنة');
  N.ok(list.items[0].amount === 500, '١٤) مبلغ النزاع متسجل');

  // ── البوليصة مش موجودة ──────────────────────────────────────────────────
  N.ok(F.finance('DZL-2026-999999') === null, '١٥) شحنة مش موجودة ⇒ null');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
