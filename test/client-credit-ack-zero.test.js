'use strict';
// ============================================================================
// CLIENT-CREDIT-ACK — إقرار الجدارة الائتمانية على العميل
//
//   - الائتمان الافتراضي **صفر** (قرار محمد: ديزل مش بتموّل). الإقرار على الصفر هو الوضع العادي،
//     مش استثناء ومش «مفيش حد ائتماني».
//   - إقرار بدون موافقة صريحة ⇒ ٤٠٠.
//   - حد موجب من غير أيام سداد ⇒ ٤٠٠ (حد ناقص مش إقرار).
//   - الحد الموجب بأيامه بيتسجل ويظهر في القراءة.
//   - الإقرار بيتسجل في credit_acks باسم الحساب والحد والأيام.
//
// التشغيل: node test/client-credit-ack-zero.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('credit-ack');
const D = require('../db');
const PO = require('../portal');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [
    ['z', 'PT-ACK-Z', 'portal', 'ack-z'],      // ائتمان صفر (الافتراضي)
    ['n', 'PT-ACK-N', 'portal', 'ack-n'],      // حد موجب من غير أيام
    ['p', 'PT-ACK-P', 'portal', 'ack-p'],      // حد موجب بأيام
  ]);
  const call = caller(PO);
  D.db.prepare('UPDATE parties SET credit_limit=50000, credit_days=NULL WHERE code=?').run('PT-ACK-N');
  D.db.prepare('UPDATE parties SET credit_limit=50000, credit_days=30 WHERE code=?').run('PT-ACK-P');

  console.log('== ١) القراءة على ائتمان صفر ==');
  const g = await call(['portal', 'credit-ack'], 'GET', U.z);
  ok('القراءة ٢٠٠', g.status === 200, JSON.stringify(g.error));
  ok('الحد المعروض صفر', g.payload && g.payload.limit_egp === 0, JSON.stringify(g.payload && g.payload.limit_egp));
  ok('مفيش إقرار مسجل', g.payload && g.payload.ack === null, JSON.stringify(g.payload && g.payload.ack));

  console.log('== ٢) الإقرار على الصفر ==');
  const no = await call(['portal', 'credit-ack'], 'POST', U.z, { accept: false });
  ok('بلا موافقة ⇒ ٤٠٠', no.status === 400, JSON.stringify(no.error));
  const y = await call(['portal', 'credit-ack'], 'POST', U.z, { accept: true });
  ok('الموافقة على حد صفر ⇒ ٢٠٠', y.status === 200 && y.payload.ok === true, JSON.stringify(y.payload || y.error));
  const row = D.db.prepare('SELECT limit_amount,credit_days,by FROM credit_acks WHERE party=? ORDER BY id DESC LIMIT 1').get('PT-ACK-Z');
  ok('الإقرار متسجل بحد صفر', row && Number(row.limit_amount) === 0, JSON.stringify(row));
  ok('ومكتوب مين وقّع', row && String(row.by || '').length > 0, JSON.stringify(row && row.by));
  const g2 = await call(['portal', 'credit-ack'], 'GET', U.z);
  ok('القراءة بعد الإقرار بترجّعه', g2.payload && g2.payload.ack && g2.payload.ack.limit_egp === 0, JSON.stringify(g2.payload && g2.payload.ack));

  console.log('== ٣) حد موجب من غير أيام ⇒ مرفوض ==');
  const bad = await call(['portal', 'credit-ack'], 'POST', U.n, { accept: true });
  ok('حد ٥٠٠٠٠ بلا أيام ⇒ ٤٠٠', bad.status === 400, JSON.stringify(bad.payload || bad.error));

  console.log('== ٤) حد موجب بأيامه ==');
  const good = await call(['portal', 'credit-ack'], 'POST', U.p, { accept: true });
  ok('٥٠٠٠٠ / ٣٠ يوم ⇒ ٢٠٠', good.status === 200 && good.payload.limit_egp === 50000 && good.payload.days === 30, JSON.stringify(good.payload || good.error));

  done('CLIENT-CREDIT-ACK');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
