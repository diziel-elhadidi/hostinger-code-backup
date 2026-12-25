'use strict';
// CR-02 — كود الشيت (ذاكرة ديزل): test/cr-2-supplier-consent.test.js
// ============================================================================
// test/cr-2-supplier-consent.test.js — السطر ٢: موافقة المورد
// المدخل: مورد مفعّل «بيقبل تأخير الفلوس» ومورد تاني من غير الفلتر، وطلب آجل بأيام ومبلغ.
// المخرج المتوقع: الطلب يوصل للمورد المفعّل بس، يشوف الأيام والمبلغ، يوافق بزرار في تطبيقه بعد ما يشوف شرط الخطر،
// والموافقة تتسجل بالاسم والوقت.
// ============================================================================
const H = require('./_evharness').boot('CR-02');
const CR = require('../credit-requested');
const S = require('./_crseed');
const ctx = S.seed(H);
const ok = H.ok;

(async () => {
  await S.approveLimit(H, ctx, 'C1', 500000);
  const p1 = await S.supplierPref(H, ctx, ctx.ck.s1, true);
  const p2 = await S.supplierPref(H, ctx, ctx.ck.s2, false);
  ok(p1.status === 200 && p1.json.accepts_delay === true, 'CR-02: المورد الأول فعّل «بيقبل تأخير الفلوس»', p1.status);
  ok(p2.status === 200 && p2.json.accepts_delay === false, 'CR-02: المورد التاني سايب الفلتر مقفول', p2.status);

  const created = await H.call('POST', '/api/credit-requested/requests', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 200000, days: 45 } });
  ok(created.status === 201, 'CR-02: الطلب اتعمل', created.status + ' ' + String(created.body || '').slice(0, 160));
  const code = created.json.code;
  const disp = (created.json.dispatched || []).map((x) => x.code);
  ok(disp.length === 1 && disp[0] === 'S1', 'CR-02: الطلب راح للمورد اللي عنده الفلتر بس', disp);
  const rows = CR.requestsOverview({ client: 'C1' })[0].suppliers;
  ok(rows.length === 1 && rows[0].supplier === 'S1', 'CR-02: المورد التاني مالوش صف خالص — الطلب ماوصلوش', rows);

  const s2 = await H.call('POST', '/api/credit-requested/requests/' + code + '/consent', { cookie: ctx.ck.s2, body: { decision: 'موافق', risk_ack: true } });
  ok(s2.status === 404, 'CR-02: مورد مش في الفلتر مايقدرش يوافق (٤٠٤)', s2.status);

  // المورد بيشوف الأيام والمبلغ قبل ما يوافق
  const mine = await H.call('GET', '/api/credit-requested/mine', { cookie: ctx.ck.s1 });
  ok(mine.status === 200 && mine.json.rows.length === 1 && mine.json.rows[0].days === 45 && mine.json.rows[0].amount === 200000, 'CR-02: المورد شايف الأيام (٤٥) والمبلغ (٢٠٠٬٠٠٠) قبل الموافقة', mine.json && mine.json.rows);
  ok(mine.json && mine.json.terms && /ديزل مابتدفعش من جيبها/.test(mine.json.terms.text_ar), 'CR-02: شرط الخطر معروض على المورد قبل الموافقة');

  const noAck = await H.call('POST', '/api/credit-requested/requests/' + code + '/consent', { cookie: ctx.ck.s1, body: { decision: 'موافق' } });
  ok(noAck.status === 422 && noAck.json.code === 'CR_RISK_ACK', 'CR-02: موافقة من غير تأكيد شرط الخطر مرفوضة (٤٢٢)', noAck.status);

  const yes = await H.call('POST', '/api/credit-requested/requests/' + code + '/consent', { cookie: ctx.ck.s1, body: { decision: 'موافق', risk_ack: true, name: 'أحمد المورد' } });
  ok(yes.status === 200 && yes.json.status === 'موافق', 'CR-02: الموافقة اتمت بزرار المورد', yes.status);
  ok(yes.json.decided_by === 'أحمد المورد' && !!yes.json.decided_at, 'CR-02: الموافقة مسجلة بالاسم والوقت', yes.json);
  ok(yes.json.request_status === 'موافق', 'CR-02: الطلب بقى «موافق» لما كل الموردين وافقوا', yes.json.request_status);

  const auditRow = ctx.db.prepare("SELECT * FROM audit WHERE action='cr_supplier_approved' ORDER BY id DESC LIMIT 1").get();
  ok(!!auditRow && String(auditRow.user) === 'أحمد المورد', 'CR-02: صف تدقيق باسم المورد', auditRow && auditRow.user);

  // مورد رافض = الطلب مرفوض
  const c2 = await H.call('POST', '/api/credit-requested/requests', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 50000, days: 30 } });
  const no = await H.call('POST', '/api/credit-requested/requests/' + c2.json.code + '/consent', { cookie: ctx.ck.s1, body: { decision: 'رافض', name: 'أحمد المورد' } });
  ok(no.status === 200 && no.json.request_status === 'مرفوض', 'CR-02: رفض المورد بيقفل الطلب', no.json);

  H.done();
})().catch((e) => { console.error('ERR', (e && e.stack) || e); process.exit(1); });
