'use strict';
// ASSIGN-GATE-READS-DIFFERENT-SOURCE — بند: «حارس الإسناد بيرفض السواق رغم إن مستنداته ال٣
// (صورة · سجل تجاري · تأمين) مرفوعة ومعتمدة والتوثيق ٦٥٪ — بيقرا من مصدر تاني غير docscore/attachments».
// المطلوب: السواق اللي مستنداته ال٣ معتمدة على ملفه يعدّي بوابة الإسناد.
const N = require('./_named')('ASSIGN-GATE-READS-DIFFERENT-SOURCE');
const H = require('./_evharness').boot('assignsrc');
const AG = require('../assigngate');
(() => {
  const sqlRun = (q) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(q).run(); } finally { d.close(); } };
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق مستندات', phone: '01000003370', status: 'معتمد', approval: 'معتمد', license_exp: '2028-12-31', national_id: '30001161882709', is_test: 0 }, 'test'));
  // المستندات ال٣ معتمدة على ملف السواق — نفس جدول attachments اللي docscore بيقرا منه
  for (const k of ['صورة وجه', 'بطاقة / سجل تجاري', 'تأمين']) {
    sqlRun("INSERT INTO attachments(entity,ref_code,kind,name,review,stored) VALUES('drivers','" + driver + "','" + k + "','doc.jpg','معتمد','fixture')");
  }
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'AG-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const past = N.codeOf(H.D.insert('operations', { truck, driver, status: 'تم التسليم', start_date: '2026-11-01', delivery_date: '2026-11-05' }, 'test'));
  sqlRun("UPDATE operations SET is_test=0 WHERE code='" + past + "'");
  sqlRun("UPDATE drivers SET is_test=0 WHERE code='" + driver + "'");
  const r = AG.check(driver);
  N.ok(!!r && r.ok === true, 'السواق بمستنداته ال٣ المعتمدة بيعدّي بوابة الإسناد', JSON.stringify(r && { ok: r.ok, missing: r.missing, detail: r.detail }));
  N.done();
})();
