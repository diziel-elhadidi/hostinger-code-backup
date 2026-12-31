'use strict';
// ============================================================================
// test/DBOL-VERSION-LOG.test.js — البند: DBOL-VERSION-LOG
//   «سجل إصدارات البوليصة — كل تعديل بيكوّن إصدار جديد، والقديم ميتحذفش، ومين عدّل وامتى»
//   معيار القبول: تعديل واحد ⇒ إصدار جديد، والإصدار القديم لسه مقروء، ومعاه اسم اللي عدّل ووقته.
//   node test/DBOL-VERSION-LOG.test.js
// ============================================================================
const N = require('./_named')('DBOL-VERSION-LOG');
const B = N.req('bol');
const D = N.boot();
const db = D.db;

try {
  // إصدار v1 من مسار الإصدار الحقيقي (isTest = من غير بوابة المسار)
  const snap1 = { route: { from_place: 'القاهرة', to_place: 'الإسكندرية' }, cargo: { desc: 'حديد', tons: 20 }, money: { client_total: 10000 } };
  const v1 = B.issue({ opCode: 'OP-VL-1', snapshot: snap1, isTest: true }, 'mohamed');
  N.ok(!!v1 && v1.version === 1, '١) إصدار أول = v1');
  N.ok(Array.isArray(v1.version_log) && v1.version_log.length === 1, '٢) سجل الإصدارات فيه صف واحد بعد الإصدار');
  N.ok(v1.version_log[0].readable === true && v1.version_log[0].snapshot && v1.version_log[0].snapshot.cargo.desc === 'حديد', '٣) لقطة v1 محفوظة ومقروءة');
  N.ok(v1.version_log[0].changed_by === 'mohamed' && !!v1.version_log[0].changed_at, '٤) v1 معاه مين أصدره وامتى');

  // تعديل واحد ⇒ إصدار جديد
  const snap2 = Object.assign({}, snap1, { cargo: { desc: 'حديد مسلح', tons: 21 } });
  const v2 = B.bumpVersion(v1.id, { snapshot: snap2, changeNote: 'تصحيح وصف البضاعة والحمولة' }, 'ops.sales');
  N.ok(!!v2 && v2.version === 2, '٥) تعديل واحد ⇒ إصدار v2');
  N.ok(v2.version_log.length === 2, '٦) السجل فيه إصدارين (القديم مااتحذفش)');
  const log = v2.version_log.slice().sort((a, b) => a.version - b.version);
  N.ok(log[0].version === 1 && log[0].snapshot && log[0].snapshot.cargo.desc === 'حديد', '٧) الإصدار القديم لسه مقروء بلقطته الأصلية');
  N.ok(log[1].version === 2 && log[1].snapshot && log[1].snapshot.cargo.desc === 'حديد مسلح', '٨) الإصدار الجديد بلقطته الجديدة');
  N.ok(log[1].changed_by === 'ops.sales' && log[1].change_note === 'تصحيح وصف البضاعة والحمولة', '٩) مين عدّل + وصف التعديل على v2');

  // القراءة من جديد بعد التعديل: نفس النتيجة (مش من الكاش)
  const again = B.get(v1.id);
  N.ok(again.version === 2 && again.version_log.length === 2, '١٠) إعادة القراءة من القاعدة بتشوف نفس السجل');
  N.ok(again.snapshot.cargo.desc === 'حديد مسلح', '١١) البوليصة نفسها على آخر لقطة');

  // تعديل تاني ⇒ v3، والسجل بيكبر ومفيش حذف
  const v3 = B.bumpVersion(v1.id, { snapshot: Object.assign({}, snap2, { cargo: { desc: 'حديد مسلح', tons: 22 } }) }, 'ops.sales');
  N.ok(v3.version === 3 && v3.version_log.length === 3, '١٢) تعديل تاني ⇒ v3 والسجل ٣ إصدارات');
  N.ok(v3.version_log.filter((x) => x.readable).length === 3, '١٣) كل الإصدارات التلاتة مقروءة');

  // الحذف ممنوع: مفيش أي مسار في الكود بيمسح صفوف bol_versions
  const SRC = N.read('bol.js');
  N.ok(!/DELETE\s+FROM\s+bol_versions/i.test(SRC), '١٤) مفيش DELETE على bol_versions في الكود');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
