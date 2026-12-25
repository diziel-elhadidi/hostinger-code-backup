'use strict';
// PAYTRANSFER-EXPIRE-ZERO — `return 0` في expireConfirms: تحويل بانتظار التأكيد كان يقعد معلّق للأبد.
//   قبل: أي خطأ في الفحص (قاعدة/جدول/استعلام) بيرجع 0 — نفس رقم «مفيش حاجة انتهت» — والمستدعي queue() بيبلعه.
//   يعني تحويل معلّق بيقعد مفتوح بلا انتهاء ولا أثر يدل على إن الفحص وقع.
//   بعد: 0 = اتنفّذ ومفيش حاجة انتهت · -1 = الفحص نفسه فشل، وبيتسجّل في التدقيق (client_transfer_expire_failed)
//   وprocsafe، وqueue() بتسجّل تحذير صريح.
//   node test/paytransfer-expire-zero.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('payexp-');
const D = require('../db');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const PT = require('../paytransfer');

const hrsAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
function mkTransfer(ref, hrs) {
  const info = D.db.prepare("INSERT INTO client_transfers(operation,party,amount,cur,channel,ref_no,transfer_ref,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run('OP-' + ref, 'C-1', 1000, 'EGP', 'bank', ref, ref, PT.PENDING, 'tester', new Date().toISOString());
  const id = Number(info.lastInsertRowid);
  D.db.prepare("INSERT INTO money_confirms(entity,entity_id,amount,cur,requested_by,requested_at) VALUES('client_transfers',?,?,?,?,?)").run(String(id), 1000, 'EGP', 'tester', hrsAgo(hrs == null ? 30 : hrs));
  return id;
}
const rowOf = (id) => D.db.prepare('SELECT status,decided_by,decision_note FROM client_transfers WHERE id=?').get(id);
const confirmRow = (id) => D.db.prepare("SELECT 1 FROM money_confirms WHERE entity='client_transfers' AND entity_id=?").get(String(id));

// ١) تحويل عدّت عليه المهلة (٣٠ ساعة والمهلة ٢٤) → اترفض تلقائيًا
const oldId = mkTransfer('T-OLD', 30);
ok('المهلة الافتراضية ٢٤ ساعة', PT.CONFIRM_HOURS() === 24, String(PT.CONFIRM_HOURS()));
const n1 = PT.expireConfirms();
const r1 = rowOf(oldId);
ok('الفحص رجّع عدد اللي انتهى (١)', n1 === 1, String(n1));
ok('التحويل المعلّق اترفض تلقائيًا', r1 && r1.status === PT.REJECTED && r1.decided_by === 'system', JSON.stringify(r1));
ok('سبب الرفض مكتوب', /انتهت المهلة/.test(String((r1 || {}).decision_note || '')), JSON.stringify((r1 || {}).decision_note));
ok('صف التأكيد اتشال بعد الرفض', !confirmRow(oldId));
ok('التدقيق فيه client_transfer_expired', !!D.db.prepare("SELECT 1 FROM audit WHERE action='client_transfer_expired'").get());

// ٢) تحويل لسه في المهلة → مفيش انتهاء، و0 معناها «اتنفّذ ومفيش حاجة»
const freshId = mkTransfer('T-NEW', 1);
const n2 = PT.expireConfirms();
ok('اللي في المهلة مش بيتلمس', rowOf(freshId).status === PT.PENDING && !!confirmRow(freshId));
ok('مفيش حاجة انتهت = 0 (مش فشل)', n2 === 0, String(n2));

// ٣) الفحص نفسه بيفشل → -1 مش 0، ومسجّل، ومفيش استثناء
D.db.exec('ALTER TABLE money_confirms RENAME TO money_confirms_off');
let threw = null, n3 = null;
try { n3 = PT.expireConfirms(); } catch (e) { threw = e; }
ok('فشل الفحص: مفيش استثناء', threw === null, threw && threw.message);
ok('فشل الفحص بيرجع -1 مش 0', n3 === -1, String(n3));
ok('فشل الفحص متسجّل في التدقيق', !!D.db.prepare("SELECT 1 FROM audit WHERE action='client_transfer_expire_failed'").get());
ok('التحويل لسه معلّق (مفيش رفض كاذب)', rowOf(freshId).status === PT.PENDING);
// queue() بتشتغل وبتسجّل تحذير
let qThrew = null, q = null;
try { q = PT.queue(); } catch (e) { qThrew = e; }
ok('queue() مش بتقع لما الفحص يفشل', qThrew === null && Array.isArray(q), qThrew && qThrew.message);
ok('queue() بتسجّل تحذير الفحص', !!D.db.prepare("SELECT 1 FROM audit WHERE action='client_transfer_expire_queue_warn'").get());
D.db.exec('ALTER TABLE money_confirms_off RENAME TO money_confirms');

// ٤) بعد رجوع الجدول الفحص بيرجع يشتغل
const n4 = PT.expireConfirms();
ok('بعد رجوع الجدول: الفحص شغال تاني وبيعدّي اللي في المهلة', n4 === 0, String(n4));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
