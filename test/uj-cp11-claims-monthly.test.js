'use strict';
// ============================================================================
// test/uj-cp11-claims-monthly.test.js — بند UJ-CP-11: «تقرير تعويضات شهري».
//
// قبل الإصلاح: claimstore.js كان فيه قايمة مطالبات بفلتر حالة بس — صفر تجميع شهري
// بالنوع أو الطرف، فالرقم اللي بيتعرض في أي تقرير تعويضات مكانش موجود.
// بعد الإصلاح: monthly(month) + GET /api/claims/monthly — تجميع بالنوع والطرف والحالة
// وشركة التأمين + إجماليات + عدّاد المهل الفايتة.
//
// الأرقام محسوبة بالإيد:
//   شهر 2026-11: مطالبتين للمطعم؟ لأ — حادث «تلف بضاعة» للعميل أ بـ٥٠٠٠ (مقبولة)
//                وحادث «تأخير» للعميل ب بـ٣٠٠٠ (مفتوحة، فاتت مهلة الإخطار)
//   → إجمالي: ٢ مطالبة · ٨٠٠٠ · مفتوحة ١ · مقبولة ١ · متأخرة ١
//   شهر 2026-12: مطالبة واحدة ١٠٠٠ (مرفوضة) → مش بتظهر في تقرير نوفمبر
//
//   node test/uj-cp11-claims-monthly.test.js
// ============================================================================
const H = require('./_evharness').boot('ujcp11');
const { ins, db } = H;
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const acc = H.user('acc11', 'accountant');
const opsU = H.user('ops11', 'operations');
const prt = H.user('prt11', 'portal');
const ckA = H.sess(acc), ckO = H.sess(opsU), ckP = H.sess(prt);

ins('parties', { code: 'CL-11-A', name: 'عميل التعويضات أ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('parties', { code: 'CL-11-B', name: 'عميل التعويضات ب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('incidents', { code: 'INC-11-1', date: '2026-11-04', type: 'تلف بضاعة', title: 'حادث ١', details: 'تفاصيل' });
ins('incidents', { code: 'INC-11-2', date: '2026-11-19', type: 'تأخير', title: 'حادث ٢', details: 'تفاصيل' });
ins('incidents', { code: 'INC-11-3', date: '2026-12-02', type: 'تلف بضاعة', title: 'حادث ٣', details: 'تفاصيل' });

require('../claimstore').ensure();
const C = db.prepare('INSERT INTO claims(code,incident,date,party,amount,insurer,status,notify_by,notified_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
C.run('CLM-11-1', 'INC-11-1', '2026-11-04', 'CL-11-A', 5000, 'شركة تأمين أ', 'مقبولة', '2026-11-05T10:00:00Z', '2026-11-05T09:00:00Z', '2026-11-04T09:00:00Z');
C.run('CLM-11-2', 'INC-11-2', '2026-11-19', 'CL-11-B', 3000, 'شركة تأمين ب', 'مفتوحة', '2026-11-20T10:00:00Z', null, '2026-11-19T09:00:00Z');
C.run('CLM-11-3', 'INC-11-3', '2026-12-02', 'CL-11-A', 1000, 'شركة تأمين أ', 'مرفوضة', '2026-12-03T10:00:00Z', '2026-12-03T08:00:00Z', '2026-12-02T09:00:00Z');

(async () => {
  const r = await H.call('GET', '/api/claims/monthly?month=2026-11', { cookie: ckA });
  ok(r.status === 200, 'المحاسب يفتح تقرير التعويضات الشهري (200)', r.status + ' ' + (r.body || '').slice(0, 160));
  const j = r.json || {};
  const t = j.totals || {};
  ok(j.month === '2026-11', 'الشهر اللي اتطلب', j.month);
  ok(t.claims === 2, 'مطالبتين في نوفمبر (ديسمبر مش داخلة)', t.claims);
  ok(t.amount === 8000, 'إجمالي المبالغ ٨٠٠٠', t.amount);
  ok(t.open === 1 && t.accepted === 1, 'مفتوحة ١ · مقبولة ١', { open: t.open, accepted: t.accepted });
  ok(t.overdue === 1, 'مطالبة واحدة فاتت مهلة الإخطار', t.overdue);

  const type1 = (j.by_type || []).find((x) => x.key === 'تلف بضاعة') || {};
  ok(type1.claims === 1 && type1.amount === 5000, 'تجميع بالنوع: تلف بضاعة ١ بـ٥٠٠٠', type1);
  const pA = (j.by_party || []).find((x) => x.key === 'عميل التعويضات أ') || {};
  ok(pA.claims === 1 && pA.amount === 5000, 'تجميع بالطرف: العميل أ ١ بـ٥٠٠٠', pA);
  const stOpen = (j.by_status || []).find((x) => x.key === 'مفتوحة') || {};
  ok(stOpen.claims === 1, 'تجميع بالحالة: مفتوحة ١', stOpen);
  const ins1 = (j.by_insurer || []).find((x) => x.key === 'شركة تأمين ب') || {};
  ok(ins1.amount === 3000, 'تجميع بشركة التأمين', ins1);

  const r2 = await H.call('GET', '/api/claims/monthly?month=2026-12', { cookie: ckA });
  ok((r2.json || {}).totals.amount === 1000, 'ديسمبر: مطالبة واحدة ١٠٠٠', ((r2.json || {}).totals || {}).amount);

  const r3 = await H.call('GET', '/api/claims/monthly?month=2026-11', { cookie: ckO });
  ok(r3.status === 200, 'دور العمليات يقدر يقرا', r3.status);
  const r4 = await H.call('GET', '/api/claims/monthly?month=2026-11', { cookie: ckP });
  ok(r4.status === 403, 'حساب بوابة العميل ممنوع (403)', r4.status);

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-CP-11: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
