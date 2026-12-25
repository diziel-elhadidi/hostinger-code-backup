'use strict';
// CR-03 — كود الشيت (ذاكرة ديزل): test/cr-3-statement.test.js
// ============================================================================
// test/cr-3-statement.test.js — السطر ٣: المستخلص
// المدخل: ٣ نقلات منفذة في ديسمبر للعميل C1 بمبلغ ١٠٠٬٠٠٠ لكل واحدة.
// المخرج المتوقع: مستخلص فيه النقلات ومبالغها وخصوماتها وصافيها (٣٠٠٬٠٠٠)، العميل بيعتمده،
// ومن يوم الاعتماد بيتحسب ميعاد الدفع (الأيام من الإعدادات).
// ============================================================================
const H = require('./_evharness').boot('CR-03');
const CR = require('../credit-requested');
const S = require('./_crseed');
const ctx = S.seed(H);
const ok = H.ok;

(async () => {
  await S.approveLimit(H, ctx, 'C1', 500000);
  const mk = await H.call('POST', '/api/credit-requested/statements', { cookie: ctx.ck.adm, body: { client: 'C1', from: '2026-12-01', to: '2026-12-31' } });
  ok(mk.status === 201, 'CR-03: المستخلص اتعمل للفترة', mk.status + ' ' + String(mk.body || '').slice(0, 160));
  const j = mk.json || {};
  ok((j.lines || []).length === 3, 'CR-03: المستخلص فيه ٣ نقلات منفذة في الفترة بس', (j.lines || []).length);
  ok(j.gross === 300000 && j.net === 300000 && j.deductions === 0, 'CR-03: الإجمالي ٣٠٠٬٠٠٠ والصافي ٣٠٠٬٠٠٠ من غير خصومات', j);

  const empty = await H.call('POST', '/api/credit-requested/statements', { cookie: ctx.ck.adm, body: { client: 'C1', from: '2026-10-01', to: '2026-10-31' } });
  ok(empty.status === 422 && empty.json.code === 'CR_EMPTY', 'CR-03: فترة مفيهاش نقلات مرفوضة (٤٢٢)', empty.status);

  const before = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty', { cookie: ctx.ck.adm });
  ok(before.status === 200 && before.json.applicable === false && before.json.why === 'NOT_APPROVED', 'CR-03: قبل الاعتماد مفيش غرامة ولا ميعاد دفع', before.json && before.json.why);
  ok(before.json.outstanding === 300000 && before.json.overdue === 0, 'CR-03: المستحق ٣٠٠٬٠٠٠ والمتأخر صفر (ميعاد الدفع لسه مجاش)', before.json && [before.json.outstanding, before.json.overdue]);

  // الاعتماد من حساب العميل نفسه، بتاريخ اعتماد ١ ديسمبر
  const ap = await H.call('POST', '/api/credit-requested/statements/' + j.code + '/approve', { cookie: ctx.ck.c1, body: { on: '2026-12-01' } });
  ok(ap.status === 200 && ap.json.status === 'معتمد', 'CR-03: العميل اعتمد المستخلص', ap.status + ' ' + String(ap.body || '').slice(0, 120));
  ok(ap.json.due_date === '2027-01-30', 'CR-03: ميعاد الدفع = يوم الاعتماد + ٦٠ يوم (من الإعدادات)', ap.json.due_date);
  ok(ap.json.credit_days === 60, 'CR-03: المدة ٦٠ يوم من الإعدادات مش من الكود', ap.json.credit_days);

  const twice = await H.call('POST', '/api/credit-requested/statements/' + j.code + '/approve', { cookie: ctx.ck.c1, body: {} });
  ok(twice.status === 409, 'CR-03: اعتماد تاني لنفس المستخلص مرفوض (٤٠٩)', twice.status);

  // قرار محمد ١١:٤١م: الكشف لازم يطابق — صافي = مدفوع + مستحق بالقرش، والتحصيل بيحرّك الاتنين
  const rec0 = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty?as_of=2026-12-20', { cookie: ctx.ck.adm });
  ok(rec0.json.paid === 0 && rec0.json.outstanding === 300000 && rec0.json.reconcile === true, 'CR-03: قبل أي تحصيل — مدفوع ٠ + مستحق ٣٠٠٬٠٠٠ = الصافي (مطابقة)', rec0.json && [rec0.json.paid, rec0.json.outstanding, rec0.json.reconcile]);
  const c1 = await H.call('POST', '/api/credit-requested/statements/' + j.code + '/collect', { cookie: ctx.ck.adm, body: { amount: 50000 } });
  ok(c1.status === 200, 'CR-03: تحصيل ٥٠٬٠٠٠ اتسجل', c1.status);
  const rec1 = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty?as_of=2026-12-20', { cookie: ctx.ck.adm });
  ok(rec1.json.paid === 50000 && rec1.json.outstanding === 250000, 'CR-03: بعد التحصيل — مدفوع ٥٠٬٠٠٠ ومستحق ٢٥٠٬٠٠٠', [rec1.json.paid, rec1.json.outstanding]);
  ok(Math.round((rec1.json.paid + rec1.json.outstanding) * 100) === Math.round(rec1.json.net * 100) && rec1.json.reconcile === true, 'CR-03: مدفوع + مستحق = الصافي بالقرش (٣٠٠٬٠٠٠)', [rec1.json.paid, rec1.json.outstanding, rec1.json.net]);
  const c2 = await H.call('POST', '/api/credit-requested/statements/' + j.code + '/collect', { cookie: ctx.ck.adm, body: { amount: 25000 } });
  const rec2 = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty?as_of=2026-12-20', { cookie: ctx.ck.adm });
  ok(c2.status === 200 && rec2.json.paid === 75000 && rec2.json.outstanding === 225000, 'CR-03: تحصيل تاني ٢٥٬٠٠٠ — المدفوع زاد والمستحق قل بنفس المقدار', [rec2.json.paid, rec2.json.outstanding]);
  ok(rec2.json.paid + rec2.json.outstanding === rec2.json.net && rec2.json.mismatch === null, 'CR-03: المطابقة متحققة والفرق null — مفيش رقم مخفي', [rec2.json.paid, rec2.json.outstanding, rec2.json.net, rec2.json.mismatch]);
  const after = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty?as_of=2026-12-20', { cookie: ctx.ck.adm });
  ok(after.json.overdue === 0 && after.json.amount === 0, 'CR-03: قبل الميعاد — متأخر صفر وغرامة صفر (على المتأخر مش على المستحق)', after.json && [after.json.overdue, after.json.amount]);
  const st = ctx.db.prepare('SELECT status, approved_by, due_date FROM cr_statements WHERE code=?').get(j.code);
  ok(st.status === 'معتمد' && !!st.approved_by && st.due_date === '2027-01-30', 'CR-03: المستخلص معتمد ومربوط بميعاد دفع على القاعدة', st);

  // المستخلص بيتقفل على العميل صاحبه: عميل تاني مايشوفوش
  const other = await H.call('GET', '/api/credit-requested/statements/' + j.code, { cookie: ctx.ck.c2 });
  ok(other.status === 403, 'CR-03: مستخلص عميل تاني ممنوع على حساب مش صاحبه (٤٠٣)', other.status);

  H.done();
})().catch((e) => { console.error('ERR', (e && e.stack) || e); process.exit(1); });
