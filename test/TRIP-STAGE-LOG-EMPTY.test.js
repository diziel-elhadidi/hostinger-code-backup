'use strict';
// TRIP-STAGE-LOG-EMPTY — بند: «سجل مراحل النقلة فاضي: الشاشة بتعرض المرحلة من حالة النقلة (STATUS_STAGE)
// مش من الأحداث — التايم لاين بيقول ١٣ من غير أي حدث». المطلوب: المرحلة المعروضة تيجي من الأحداث المسجلة،
// ونقلة من غير أي حدث متقولش إنها وصلت مرحلة.
const N = require('./_named')('TRIP-STAGE-LOG-EMPTY');
const H = require('./_evharness').boot('stagelog');
const SG = require('../stages');
(() => {
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'SL-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق إس إل', phone: '01000003350', status: 'معتمد', approval: 'معتمد', is_test: 0 }, 'test'));
  const op = N.codeOf(H.D.insert('operations', { truck, driver, status: 'تم التسليم', start_date: '2026-12-10' }, 'test'));
  const events = H.D.db.prepare('SELECT COUNT(*) n FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0').get(op).n;
  N.ok(events === 0, 'قبل الفحص: النقلة مفيهاش أي حدث مرحلة مسجّل', String(events));
  const no = SG.stageNoOf({ code: op, status: 'تم التسليم' });
  N.ok(no !== 13, 'النقلة مش بتظهر «مرحلة ١٣» من غير أي حدث — المرحلة من السجل مش من الحالة', 'stageNoOf=' + no);
  N.ok(no <= 2, 'المرحلة المعروضة بتبقى قد السجل الفعلي (صفر/إنشاء)', 'stageNoOf=' + no);
  N.done();
})();
