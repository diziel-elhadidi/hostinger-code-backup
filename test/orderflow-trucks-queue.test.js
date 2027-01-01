'use strict';
// ============================================================================
// ORDER-FLOW-TRUCKS-QUEUE — طابور قبول الشاحنات (٢٩ ديسمبر ٢٠٢٦)
//   العربية تدخل «مستنية قبول»، يتراجع ورقها ورخصها، والقبول مسجّل بمين وامتى.
//   شاحنة ورقها ناقص ما تتقبلش. وطابور الشاحنات مش ظاهر لدور تاني.
//   node test/orderflow-trucks-queue.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('oftrucks');
const D = H.D, ins = H.ins, ok = H.ok;
const OF = require(path.join(__dirname, '..', 'orderflow'));

const now = D.now();
const DATA = { username: 'd1', name: 'مسؤول بيانات', role: 'data' };

(async () => {
  ins('trucks', { code: 'TR-OK', head_plate: 'ط ب ج 1234', type: 'تريلا', supplier: 'SUP-1', approval: 'بانتظار الموافقة', head_exp: '2027-12-31', insurance_exp: '2027-06-30', created_at: now });
  ins('trucks', { code: 'TR-BAD', head_plate: 'ط ب ج 5678', type: 'نقل', supplier: 'SUP-1', approval: 'بانتظار الموافقة', head_exp: '', insurance_exp: '2027-06-30', created_at: now });

  const q = OF.queueRows('trucks', DATA);
  const codes = q.map((x) => x.code);
  ok(codes.indexOf('TR-OK') >= 0 && codes.indexOf('TR-BAD') >= 0, 'الشاحنات المستنية قبول ظاهرة في طابورها', codes.join(','));
  ok(q.find((x) => x.code === 'TR-BAD').issues.length >= 1, 'شاحنة ترخيصها مش مسجل بيظهر عليها النقص', JSON.stringify((q.find((x) => x.code === 'TR-BAD') || {}).issues));

  let err = null;
  try { OF.acceptTruck('TR-BAD', { u: DATA }); } catch (e) { err = e; }
  ok(!!err && err.status === 409, 'قبول شاحنة ورقها ناقص مرفوض', err && (err.status + ' ' + err.message));
  ok(String((D.db.prepare("SELECT approval FROM trucks WHERE code='TR-BAD'").get() || {}).approval || '') !== 'معتمد', 'الشاحنة الناقصة ماتقبلتش');

  const acc = OF.acceptTruck('TR-OK', { u: DATA });
  ok(acc.ok && acc.approval === 'معتمد', 'الشاحنة الكاملة اتقبلت', JSON.stringify(acc));
  const row = D.db.prepare("SELECT approval, approval_by, approval_at FROM trucks WHERE code='TR-OK'").get();
  ok(row.approval === 'معتمد' && !!row.approval_by && !!row.approval_at, 'القبول مسجّل بمين وامتى', JSON.stringify(row));
  ok(OF.queueRows('trucks', DATA).map((x) => x.code).indexOf('TR-OK') < 0, 'الشاحنة المقبولة خرجت من الطابور');

  let err2 = null;
  try { OF.acceptTruck('TR-BAD', { u: { username: 's1', role: 'sales' } }); } catch (e) { err2 = e; }
  ok(!!err2 && err2.status === 403, 'قبول الشاحنات مش من صلاحية المبيعات', err2 && (err2.status + ' ' + err2.message));

  const qSales = OF.queues({ role: 'sales' }).map((x) => x.key);
  ok(qSales.indexOf('trucks') < 0, 'المبيعات مش شايفة طابور الشاحنات', qSales.join(','));
  const qData = OF.queues(DATA).map((x) => x.key);
  ok(qData.indexOf('trucks') >= 0 && qData.indexOf('docs') < 0 && qData.indexOf('pricing') < 0, 'البيانات تشوف طابور الشاحنات وبس', qData.join(','));

  // رفض بسبب
  let err3 = null;
  try { OF.rejectTruck('TR-BAD', { u: DATA, reason: 'ناقص' }); } catch (e) { err3 = e; }
  ok(!!err3 && err3.status === 400, 'رفض الشاحنة من غير سبب كافٍ مرفوض', err3 && err3.message);
  const rej = OF.rejectTruck('TR-BAD', { u: DATA, reason: 'ترخيص العربية مش مرفوع — ارفعه الأول' });
  ok(rej.ok && rej.approval === 'مرفوض', 'رفض الشاحنة اتسجل بسبب', JSON.stringify(rej));

  H.done();
})();
