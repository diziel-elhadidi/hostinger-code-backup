'use strict';
// 2026-12-20 (أمر main): عربية برخصة منتهية أو غير مسجلة ما تتسندش على نقلة.
// التيست ده بيشتغل على قاعدة في الذاكرة: بيحط عربية منتهية وعربية سارية، وبيتأكد إن
// بوابة الإسناد بترفض المنتهية برسالة واضحة، وبتعدّي السارية، ومابتلمسش نقلة شغالة على نفس العربية.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY, head_plate TEXT, head_exp TEXT, insurance_exp TEXT, status TEXT)');
db.prepare('INSERT INTO trucks (code,head_plate,head_exp,insurance_exp,status) VALUES (?,?,?,?,?)')
  .run('TR-014', 'ر ك د 5292', '2026-10-20', '2027-10-15', 'متاحة');
db.prepare('INSERT INTO trucks (code,head_plate,head_exp,insurance_exp,status) VALUES (?,?,?,?,?)')
  .run('TR-001', 'أ ه م 5748', '2028-09-11', '2028-06-27', 'متاحة');
db.prepare('INSERT INTO trucks (code,head_plate,head_exp,insurance_exp,status) VALUES (?,?,?,?,?)')
  .run('TR-EMPTY', 'ب ل ا 0000', '', '2028-01-01', 'متاحة');

// db الحقيقي بيتفتح على ملف ومحتاج حارس بيئة — نستبدله بالذاكرة قبل تحميل licgate
const dbPath = require.resolve('../db');
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true, exports: {
    db, noTest: () => '', getSettings: () => ({}), now: () => new Date().toISOString(), audit: () => {}
  }
};
const LG = require('../licgate');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m); } };

ok(typeof LG.truckAssignIssues === 'function', 'licgate بيصدّر truckAssignIssues (بوابة الإسناد)');
if (typeof LG.truckAssignIssues === 'function') {
  const bad = LG.truckAssignIssues('TR-014', null, '2026-12-20');
  ok(bad.length === 1 && /منتهٍ/.test(bad[0].msg) && /2026-10-20/.test(bad[0].msg), 'عربية رخصتها منتهية = مرفوضة برسالة فيها التاريخ (' + (bad[0] && bad[0].msg) + ')');
  const good = LG.truckAssignIssues('TR-001', null, '2026-12-20');
  ok(good.length === 0, 'عربية رخصتها سارية = بتعدي');
  const empty = LG.truckAssignIssues('TR-EMPTY', null, '2026-12-20');
  ok(empty.length === 1 && /غير مسجّل/.test(empty[0].msg), 'رخصة فاضية = غير مرخصة = مرفوضة');
  const same = LG.truckAssignIssues('TR-014', 'TR-014', '2026-12-20');
  ok(same.length === 0, 'نفس العربية على نقلة شغالة = مسموح (مفيش إسناد جديد)');
  const swap = LG.truckAssignIssues('TR-014', 'TR-001', '2026-12-20');
  ok(swap.length === 1, 'تغيير العربية لمنتهية = مرفوض');
  const unknown = LG.truckAssignIssues('TR-XXX', null, '2026-12-20');
  ok(unknown.length === 1 && /غير موجودة/.test(unknown[0].msg), 'عربية مش موجودة = مرفوضة');
}
console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
