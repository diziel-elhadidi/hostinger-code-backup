'use strict';
// CR-05 — كود الشيت (ذاكرة ديزل): test/cr-5-unpaid-risk.test.js
// ============================================================================
// test/cr-5-unpaid-risk.test.js — السطر ٥: لو العميل مادفعش خالص
// المدخل: مستخلص معتمد ٣٠٠٬٠٠٠ مش مدفوع، والعميل متأخر.
// المخرج المتوقع: المورد شايل الخطر على نصيبه وديزل مابتدفعش من جيبها (صفر)، إيقاف الخدمة بعد ١٥ يوم بس،
// الإجراء القانوني بموافقة محمد (المالك/التنفيذي) مش أي حساب، وأي تحصيل بيتوزع بنسب كل واحد.
// ============================================================================
const H = require('./_evharness').boot('CR-05');
const CR = require('../credit-requested');
const S = require('./_crseed');
const ctx = S.seed(H);
const ok = H.ok;

(async () => {
  await S.approveLimit(H, ctx, 'C1', 500000);
  const mk = await H.call('POST', '/api/credit-requested/statements', { cookie: ctx.ck.adm, body: { client: 'C1', from: '2026-12-01', to: '2026-12-31' } });
  const code = mk.json.code;
  const net = mk.json.net;                 // ٢٦ ديسمبر: الصافي بقى فيه بنود (خدمة ٢٬٢٠٠ + إداري ٣٪) — الحساب كله على الصافي
  await H.call('POST', '/api/credit-requested/statements/' + code + '/approve', { cookie: ctx.ck.c1, body: { on: '2026-12-01' } });

  // ١٠ أيام تأخير: لسه مفيش إيقاف خدمة
  const d10 = CR.penaltyView(code, '2027-02-09');
  ok(d10.stop_service === false && d10.days_to_stop === 5, 'CR-05: عند ١٠ أيام تأخير الخدمة لسه شغالة (فاضل ٥ أيام)', d10.days_to_stop);
  const early = await H.call('POST', '/api/credit-requested/statements/' + code + '/action', { cookie: ctx.ck.adm, body: { kind: 'stop_service', as_of: '2027-02-09' } });
  ok(early.status === 422 && early.json.code === 'CR_STOP_TOO_EARLY', 'CR-05: إيقاف الخدمة قبل ١٥ يوم مرفوض (٤٢٢)', early.status);

  // ١٥ يوم: الإيقاف مسموح
  const d15 = CR.penaltyView(code, '2027-02-14');
  ok(d15.stop_service === true && d15.days_late === 15, 'CR-05: عند ١٥ يوم الإيقاف مستحق', d15.days_late);
  const stop = await H.call('POST', '/api/credit-requested/statements/' + code + '/action', { cookie: ctx.ck.adm, body: { kind: 'stop_service', as_of: '2027-02-14' } });
  ok(stop.status === 200 && stop.json.action === 'stop_service', 'CR-05: إيقاف الخدمة اتنفذ واتسجل', stop.status);
  ok(!!ctx.db.prepare("SELECT 1 FROM cr_events WHERE statement=? AND kind='stop_service'").get(code), 'CR-05: الإيقاف له صف في سجل الأحداث');

  // الخطر على المورد: نصيبه من المتأخر، وديزل مابتدفعش من جيبها
  const r2 = (x) => Math.round(x * 100) / 100;
  ok(d15.supplier_bears === r2(net * 0.8), 'CR-05: المورد شايل ٨٠٪ من المتأخر (٨٠٪ من ' + net + ')', d15.supplier_bears);
  ok(d15.dzl_out_of_pocket === 0, 'CR-05: ديزل مابتدفعش من جيبها — صفر', d15.dzl_out_of_pocket);
  const terms = CR.supplierTerms();
  ok(/ديزل مابتدفعش من جيبها/.test(terms.text_ar) && /bear the risk/.test(terms.text_en), 'CR-05: الشرط مكتوب للمورد عربي وإنجليزي قبل الموافقة', terms.version);

  // الإجراء القانوني: قايمة المصرّح لهم بالأسماء (id ٣ و١٥٩) — الدور التنفيذي لوحده مش كفاية
  const admLegal = await H.call('POST', '/api/credit-requested/statements/' + code + '/action', { cookie: ctx.ck.adm, body: { kind: 'legal' } });
  ok(admLegal.status === 403 && admLegal.json.code === 'CR_LEGAL_NEEDS_OWNER', 'CR-05: الإجراء القانوني مرفوض لأي حساب غير مصرّح (٤٠٣)', admLegal.status);
  const execLegal = await H.call('POST', '/api/credit-requested/statements/' + code + '/action', { cookie: ctx.ck.exec, body: { kind: 'legal' } });
  ok(execLegal.status === 403, 'CR-05: حساب «تنفيذي» مش في القايمة ⇒ ٤٠٣ (الدور لوحده مش كفاية)', execLegal.status + ' ' + String(execLegal.body || '').slice(0, 140));
  ok(CR.cfg().legal_action_authorized.join(',') === '3,159', 'CR-05: القايمة الافتراضية للمصرّح لهم ٣ و١٥٩', CR.cfg().legal_action_authorized);
  ok(!!ctx.db.prepare("SELECT 1 FROM audit WHERE action='cr_legal_refused'").get(), 'CR-05: الرفض نفسه متسجل في التدقيق');
  // id مصرّح له في القايمة ⇒ ٢٠٠ وبيتسجل
  const authUser = H.user('auth-legal', 'executive');
  const ckAuth = H.sess(authUser);
  const setLegal = await H.call('PUT', '/api/settings', { cookie: ctx.ck.adm, body: { credit_requested: { legal_action_authorized: [authUser] } } });
  ok(setLegal.status === 200 && CR.cfg().legal_action_authorized.join(',') === String(authUser), 'CR-05: القايمة اتظبطت على الـid المصرّح له من الإعدادات', CR.cfg().legal_action_authorized);
  const execLegal2 = await H.call('POST', '/api/credit-requested/statements/' + code + '/action', { cookie: ckAuth, body: { kind: 'legal' } });
  ok(execLegal2.status === 200, 'CR-05: الحساب اللي في القايمة بيمشي الإجراء القانوني', execLegal2.status + ' ' + String(execLegal2.body || '').slice(0, 140));
  ok(!!ctx.db.prepare("SELECT 1 FROM audit WHERE action='cr_legal_approved'").get(), 'CR-05: الموافقة على الإجراء متسجلة في التدقيق');

  // أي فلوس تتحصل بتتوزع بنسب كل واحد
  const col = await H.call('POST', '/api/credit-requested/statements/' + code + '/collect', { cookie: ctx.ck.adm, body: { amount: 100000 } });
  ok(col.status === 200 && col.json.supplier === 80000 && col.json.dzl === 18000 && col.json.agent === 2000,
    'CR-05: ١٠٠٬٠٠٠ اتحصلت = ٨٠٬٠٠٠ مورد · ١٨٬٠٠٠ ديزل · ٢٬٠٠٠ وكيل', col.json);
  const pv = CR.penaltyView(code, '2027-02-14');
  ok(pv.outstanding === r2(net - 100000) && pv.overdue === r2(net - 100000), 'CR-05: المستحق قل بالمتحصل (الصافي − ١٠٠٬٠٠٠) والمتأخر = المستحق بعد الميعاد', [pv.outstanding, pv.overdue]);
  ok(pv.amount === r2(r2(net - 100000) * 2 / 100 / 30 * 15), 'CR-05: الغرامة اتحسبت على المتأخر الجديد (٢٪ ÷ ٣٠ × ١٥ يوم)', pv.amount);

  const over = await H.call('POST', '/api/credit-requested/statements/' + code + '/collect', { cookie: ctx.ck.adm, body: { amount: 500000 } });
  ok(over.status === 422, 'CR-05: تحصيل أكبر من الصافي مرفوض (٤٢٢)', over.status);

  H.done();
})().catch((e) => { console.error('ERR', (e && e.stack) || e); process.exit(1); });
