'use strict';
// CR-03 — كود الشيت (ذاكرة ديزل): test/cr-3-statement.test.js
// ============================================================================
// test/cr-3-statement.test.js — السطر ٣: المستخلص
// المدخل: ٣ نقلات منفذة في ديسمبر للعميل C1 بمبلغ ١٠٠٬٠٠٠ لكل واحدة.
// المخرج المتوقع: مستخلص ببنود كل نقلة من فاتورتها — السعر · خدمة (٢٬٢٠٠) · إداري (٣٪) · بياتة (بعد اعتماد الأدمن بس) ·
// طريق وأخرى · بوليصة الورق (لو اتطلبت) · تحويل · ضريبة الفاتورة (صفر لو مفيش) · الخصومات — والإجمالي = مجموع البنود،
// الصافي = الإجمالي − الخصومات، المستحق = الصافي − المدفوع (مطابقة ظاهرة). العميل بيعتمده، ومن يوم الاعتماد
// بيتحسب ميعاد الدفع (الأيام من الإعدادات). وكل رقم في البنود بيتغيّر لما الإعداد يتغيّر (مش ثابت في الكود).
// ============================================================================
const H = require('./_evharness').boot('CR-03');
const CR = require('../credit-requested');
const S = require('./_crseed');
const ctx = S.seed(H);
const ok = H.ok;

(async () => {
  await S.approveLimit(H, ctx, 'C1', 500000);
  // بنود كل نقلة (قرار محمد ١١:٤٢م): عطلة بانتظار اعتماد الأدمن · بوليصة مطلوبة · ضريبة على فاتورة واحدة
  ctx.db.prepare("UPDATE operations SET det_hours_c_amt=1500, det_review='بانتظار الاعتماد', need_waybill='نعم' WHERE code='OP-D1'").run();
  ctx.db.prepare("UPDATE operations SET det_hours_c_amt=1500, det_review='معتمدة' WHERE code='OP-D2'").run();
  ctx.db.prepare("UPDATE invoices SET vat_amount=2000, vat_rate=14 WHERE op_code='OP-D2'").run();
  const mk = await H.call('POST', '/api/credit-requested/statements', { cookie: ctx.ck.adm, body: { client: 'C1', from: '2026-12-01', to: '2026-12-31' } });
  ok(mk.status === 201, 'CR-03: المستخلص اتعمل للفترة', mk.status + ' ' + String(mk.body || '').slice(0, 160));
  const j = mk.json || {};
  ok((j.lines || []).length === 3, 'CR-03: المستخلص فيه ٣ نقلات منفذة في الفترة بس', (j.lines || []).length);
  // البنود: السعر + خدمة ٢٢٠٠ + إداري ٣٪ + بياتة (بعد الاعتماد) + بوليصة ٢٥٠ (لو مطلوبة) + ضريبة الفاتورة
  const L = j.lines || [];
  const l1 = L.find((x) => x.operation === 'OP-D1') || {};
  const l2 = L.find((x) => x.operation === 'OP-D2') || {};
  const l3 = L.find((x) => x.operation === 'OP-D3') || {};
  ok(l1.price === 100000 && l1.service === 2200 && l1.admin_fee === 3000, 'CR-03: النقلة الأولى — سعر ١٠٠٬٠٠٠ · خدمة ٢٬٢٠٠ · إداري ٣٬٠٠٠ (٣٪)', [l1.price, l1.service, l1.admin_fee]);
  ok(l1.detention === 0, 'CR-03: البياتة مش بتتحسب قبل اعتماد الأدمن (النقلة الأولى)', l1.detention);
  ok(l1.bol_fee === 250, 'CR-03: رسم البوليصة الورق ٢٥٠ لما اتطلبت', l1.bol_fee);
  ok(l2.detention === 1500, 'CR-03: البياتة اتحسبت بعد اعتماد الأدمن (النقلة التانية)', l2.detention);
  ok(l2.tax === 2000, 'CR-03: الضريبة من فاتورة النقلة نفسها (٢٬٠٠٠)', l2.tax);
  ok(l3.tax === 0, 'CR-03: النقلة اللي فاتورتها من غير ضريبة — العمود صفر مش مختفي', l3.tax);
  const sumComp = (x) => Math.round(((x.price || 0) + (x.service || 0) + (x.admin_fee || 0) + (x.detention || 0) + (x.road || 0) + (x.other_costs || 0) + (x.bol_fee || 0) + (x.transfer_fee || 0) + (x.tax || 0)) * 100) / 100;
  ok(L.every((x) => sumComp(x) === x.total), 'CR-03: مجموع بنود كل نقلة = إجماليها بالقرش', L.map((x) => [x.operation, sumComp(x), x.total]));
  ok(Math.round(L.reduce((a, x) => a + x.total, 0) * 100) === Math.round(j.gross * 100), 'CR-03: إجمالي المستخلص = مجموع بنود النقلات بالقرش', [j.gross, L.reduce((a, x) => a + x.total, 0)]);
  ok(l1.total === 105450 && l2.total === 108700 && l3.total === 105200, 'CR-03: إجمالي كل نقلة بالأرقام (١٠٥٬٤٥٠ · ١٠٨٬٧٠٠ · ١٠٥٬٢٠٠)', [l1.total, l2.total, l3.total]);
  ok(j.net === 319350, 'CR-03: صافي المستخلص ٣١٩٬٣٥٠ = مجموع الإجماليات', j.net);

  const empty = await H.call('POST', '/api/credit-requested/statements', { cookie: ctx.ck.adm, body: { client: 'C1', from: '2026-10-01', to: '2026-10-31' } });
  ok(empty.status === 422 && empty.json.code === 'CR_EMPTY', 'CR-03: فترة مفيهاش نقلات مرفوضة (٤٢٢)', empty.status);

  const before = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty', { cookie: ctx.ck.adm });
  ok(before.status === 200 && before.json.applicable === false && before.json.why === 'NOT_APPROVED', 'CR-03: قبل الاعتماد مفيش غرامة ولا ميعاد دفع', before.json && before.json.why);
  ok(before.json.outstanding === 319350 && before.json.overdue === 0, 'CR-03: المستحق ٣١٩٬٣٥٠ والمتأخر صفر (ميعاد الدفع لسه مجاش)', before.json && [before.json.outstanding, before.json.overdue]);

  // الاعتماد من حساب العميل نفسه، بتاريخ اعتماد ١ ديسمبر
  const ap = await H.call('POST', '/api/credit-requested/statements/' + j.code + '/approve', { cookie: ctx.ck.c1, body: { on: '2026-12-01' } });
  ok(ap.status === 200 && ap.json.status === 'معتمد', 'CR-03: العميل اعتمد المستخلص', ap.status + ' ' + String(ap.body || '').slice(0, 120));
  ok(ap.json.due_date === '2027-01-30', 'CR-03: ميعاد الدفع = يوم الاعتماد + ٦٠ يوم (من الإعدادات)', ap.json.due_date);
  ok(ap.json.credit_days === 60, 'CR-03: المدة ٦٠ يوم من الإعدادات مش من الكود', ap.json.credit_days);

  const twice = await H.call('POST', '/api/credit-requested/statements/' + j.code + '/approve', { cookie: ctx.ck.c1, body: {} });
  ok(twice.status === 409, 'CR-03: اعتماد تاني لنفس المستخلص مرفوض (٤٠٩)', twice.status);

  // قرار محمد ١١:٤١م: الكشف لازم يطابق — صافي = مدفوع + مستحق بالقرش، والتحصيل بيحرّك الاتنين
  const rec0 = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty?as_of=2026-12-20', { cookie: ctx.ck.adm });
  ok(rec0.json.paid === 0 && rec0.json.outstanding === 319350 && rec0.json.reconcile === true, 'CR-03: قبل أي تحصيل — مدفوع ٠ + مستحق ٣١٩٬٣٥٠ = الصافي (مطابقة)', rec0.json && [rec0.json.paid, rec0.json.outstanding, rec0.json.reconcile]);
  const c1 = await H.call('POST', '/api/credit-requested/statements/' + j.code + '/collect', { cookie: ctx.ck.adm, body: { amount: 50000 } });
  ok(c1.status === 200, 'CR-03: تحصيل ٥٠٬٠٠٠ اتسجل', c1.status);
  const rec1 = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty?as_of=2026-12-20', { cookie: ctx.ck.adm });
  ok(rec1.json.paid === 50000 && rec1.json.outstanding === 269350, 'CR-03: بعد التحصيل — مدفوع ٥٠٬٠٠٠ ومستحق ٢٦٩٬٣٥٠', [rec1.json.paid, rec1.json.outstanding]);
  ok(Math.round((rec1.json.paid + rec1.json.outstanding) * 100) === Math.round(rec1.json.net * 100) && rec1.json.reconcile === true, 'CR-03: مدفوع + مستحق = الصافي بالقرش (٣١٩٬٣٥٠)', [rec1.json.paid, rec1.json.outstanding, rec1.json.net]);
  const c2 = await H.call('POST', '/api/credit-requested/statements/' + j.code + '/collect', { cookie: ctx.ck.adm, body: { amount: 25000 } });
  const rec2 = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty?as_of=2026-12-20', { cookie: ctx.ck.adm });
  ok(c2.status === 200 && rec2.json.paid === 75000 && rec2.json.outstanding === 244350, 'CR-03: تحصيل تاني ٢٥٬٠٠٠ — المدفوع زاد والمستحق قل بنفس المقدار', [rec2.json.paid, rec2.json.outstanding]);
  ok(rec2.json.paid + rec2.json.outstanding === rec2.json.net && rec2.json.mismatch === null, 'CR-03: المطابقة متحققة والفرق null — مفيش رقم مخفي', [rec2.json.paid, rec2.json.outstanding, rec2.json.net, rec2.json.mismatch]);
  const after = await H.call('GET', '/api/credit-requested/statements/' + j.code + '/penalty?as_of=2026-12-20', { cookie: ctx.ck.adm });
  ok(after.json.overdue === 0 && after.json.amount === 0, 'CR-03: قبل الميعاد — متأخر صفر وغرامة صفر (على المتأخر مش على المستحق)', after.json && [after.json.overdue, after.json.amount]);
  const st = ctx.db.prepare('SELECT status, approved_by, due_date FROM cr_statements WHERE code=?').get(j.code);
  ok(st.status === 'معتمد' && !!st.approved_by && st.due_date === '2027-01-30', 'CR-03: المستخلص معتمد ومربوط بميعاد دفع على القاعدة', st);

  // المستخلص بيتقفل على العميل صاحبه: عميل تاني مايشوفوش
  const other = await H.call('GET', '/api/credit-requested/statements/' + j.code, { cookie: ctx.ck.c2 });
  ok(other.status === 403, 'CR-03: مستخلص عميل تاني ممنوع على حساب مش صاحبه (٤٠٣)', other.status);

  // قرار محمد ١١:٤٢م: كل رقم في البنود من الإعدادات — الدليل إننا نغيّرها والبنود تتغيّر معاها
  // الأرقام المالية (الإداري والبوليصة) للمالك وحده — فبنغيّرها من حساب مالك زي ما بيحصل في الشاشة
  const own = H.user('own-cr', 'admin');
  H.ins('owner_accounts', { username: 'own-cr' });
  const ckO = H.sess(own);
  const denied = await H.call('PUT', '/api/settings', { cookie: ctx.ck.adm, body: { admin_fee_pct: 0.05 } });
  ok(denied.status === 403, 'CR-03: الأدمن العادي مايقدرش يغيّر الأرقام المالية (٤٠٣ — للمالك فقط)', denied.status);
  const set = await H.call('PUT', '/api/settings', { cookie: ckO, body: { admin_fee_pct: 0.05, paper_bol_fee: 400, credit_requested: { service_fee_per_truck: 3000 } } });
  ok(set.status === 200, 'CR-03: المالك غيّر أرقام البنود من شاشة الإعدادات (خدمة ٣٬٠٠٠ · إداري ٥٪ · بوليصة ٤٠٠)', set.status + ' ' + String(set.body || '').slice(0, 120));
  const mk2 = await H.call('POST', '/api/credit-requested/statements', { cookie: ctx.ck.adm, body: { client: 'C1', from: '2026-12-01', to: '2026-12-31' } });
  const L2 = (mk2.json && mk2.json.lines) || [];
  const n1 = L2.find((x) => x.operation === 'OP-D1') || {};
  ok(n1.service === 3000 && n1.admin_fee === 5000 && n1.bol_fee === 400, 'CR-03: البنود بتقرا من الإعدادات مش من ثابت في الكود (٣٬٠٠٠ · ٥٬٠٠٠ · ٤٠٠)', [n1.service, n1.admin_fee, n1.bol_fee]);

  H.done();
})().catch((e) => { console.error('ERR', (e && e.stack) || e); process.exit(1); });
