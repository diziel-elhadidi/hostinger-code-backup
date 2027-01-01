'use strict';
// CREDIT-GATE-FAILED-NO-AUDIT (المرحلة ٥ — العربون): رفض حد الائتمان لازم يسيب أثر في التدقيق.
// كان الاسم credit_gate_failed اتشال؛ الكود بيسجّل credit_block — التيست بيقبل الاتنين
// وبيتأكد إن الصف فيه مين حاول وإيه السبب، مش رفض صامت.
const N = require('./_named')('CREDIT-GATE-FAILED-NO-AUDIT');
const H = require('./_evharness').boot('j5-cgfailed');
const G = require('../createguard');
const D = H.D;
(async () => {
  H.ins('parties', { code: 'J5-CGF', name: 'عميل حده صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  D.bump();
  const clerk = { id: H.user('j5_cgf', 'sales'), username: 'j5_cgf', name: 'j5_cgf', role: 'sales' };
  try { D.setSetting('collect', { service_stop_mode: 'warn' }); } catch (e) {}
  let e = null;
  try { G.guard('J5-CGF', clerk, { pay_terms: 'آجل ٣٠ يوم' }, { value: 9000, where: 'test.j5.cgfailed' }); } catch (x) { e = x; }
  N.ok(!!e && Number(e.status) === 409, 'الرفض بيرمي ٤٠٩ (مش تعدية)', e && (e.status + ' ' + e.code));
  const rows = D.db.prepare("SELECT action, user, detail FROM audit WHERE code='J5-CGF' AND action IN ('credit_block','credit_gate_failed')").all();
  N.ok(rows.length > 0, 'الرفض بيسيب صف تدقيق (credit_block أو credit_gate_failed)', JSON.stringify(rows).slice(0, 200));
  N.ok(rows.some((r) => String(r.user || '').trim().length > 0), 'الصف فيه اسم اللي حاول', JSON.stringify(rows[0] || {}));
  N.ok(rows.some((r) => String(r.detail || '').length > 0), 'الصف فيه تفصيل (المبلغ/الحد/السبب)', JSON.stringify(rows[0] || {}).slice(0, 200));
  N.done();
})();
