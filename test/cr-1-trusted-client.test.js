'use strict';
// CR-01 — كود الشيت (ذاكرة ديزل): test/cr-1-trusted-client.test.js
// ============================================================================
// test/cr-1-trusted-client.test.js — السطر ١: العميل الموثوق
// المدخل: عميل عنده سجل تجاري + بطاقة ضريبية، ٣ نقلات اتدفعت في ميعادها، وحد ائتماني معتمد بصف «أوامر» + عمود H.
// المخرج المتوقع: eligible=true وcredit_available=true، والعميل اللي مش موثق مايشوفش خيار الآجل ويترفض طلبه.
// ============================================================================
const H = require('./_evharness').boot('CR-01');
const CR = require('../credit-requested');
const S = require('./_crseed');
const ctx = S.seed(H);
const ok = H.ok;

(async () => {
  const e0 = CR.eligibility('C1');
  ok(e0.docs.ok === true, 'CR-01: السجل التجاري والبطاقة الضريبية موثّقين', e0.docs);
  ok(e0.on_time_trips === 3, 'CR-01: ٣ نقلات اتدفعت في ميعادها (قراءة من الفواتير والإيصالات)', e0.on_time_trips);
  ok(e0.eligible === false && e0.limit_approved === false, 'CR-01: من غير حد معتمد على «أوامر» مايتحسبش موثوق', e0.reasons);

  // حد من غير صف في «الأوامر» = مرفوض
  const noRow = await H.call('POST', '/api/credit-requested/limits', { cookie: ctx.ck.adm, body: { client: 'C1', amount: 500000 } });
  ok(noRow.status === 422 && noRow.json && noRow.json.code === 'CR_SHEET_ROW', 'CR-01: حد من غير صف «أوامر» مرفوض ٤٢٢', noRow.status + ' ' + String(noRow.body || '').slice(0, 120));

  const lim = await S.approveLimit(H, ctx, 'C1', 500000);
  ok(lim.status === 200, 'CR-01: الحد المعتمد اتسجل (٥٠٠٬٠٠٠)', lim.status);

  const e1 = CR.eligibility('C1');
  ok(e1.eligible === true && e1.credit_available === true, 'CR-01: العميل بقى موثوق والآجل متاح', e1.reasons);
  ok(e1.limit_approved === true && e1.limit_approval && e1.limit_approval.sheet_row, 'CR-01: الاعتماد مربوط بالصف والعمود H', e1.limit_approval);

  const api1 = await H.call('GET', '/api/credit-requested/eligibility?client=C1', { cookie: ctx.ck.adm });
  ok(api1.status === 200 && api1.json && api1.json.credit_available === true, 'CR-01: الـAPI بيقول الآجل متاح للعميل الموثوق', api1.status);

  const e2 = CR.eligibility('C2');
  ok(e2.eligible === false && e2.credit_available === false, 'CR-01: العميل اللي مش موثق — الآجل مقفول', e2.reasons);
  ok(e2.reasons.some((x) => /السجل التجاري|البطاقة الضريبية/.test(x)), 'CR-01: السبب مكتوب بالاسم (سجل/بطاقة)', e2.reasons);

  const api2 = await H.call('GET', '/api/credit-requested/eligibility?client=C2', { cookie: ctx.ck.adm });
  ok(api2.status === 200 && api2.json && api2.json.credit_available === false, 'CR-01: الـAPI بيقول الآجل مقفول للعميل التاني', api2.status);

  // استثناء من محمد يفتح الآجل حتى لو الشروط الرقمية مش مكتملة
  const ex = await H.call('POST', '/api/credit-requested/exceptions', { cookie: ctx.ck.adm, body: { client: 'C2', note: 'استثناء محمد' } });
  ok(ex.status === 200, 'CR-01: استثناء بموافقة محمد اتسجل', ex.status);
  const e3 = CR.eligibility('C2');
  ok(e3.eligible === true && !!e3.exception, 'CR-01: الاستثناء بيفتح الآجل للعميل', e3.exception);

  // الشاشة: العميل اللي مش موثوق مايظهرلوش زر «طلب آجل»
  const fs = require('node:fs'), path = require('node:path');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/r\.eligible \? h\('button', \{ class: 'btn ghost sm', onclick: \(\) => askRequest\(r\) \}, 'طلب آجل'\) : null/.test(APP), 'CR-01: زر «طلب آجل» بيظهر للموثوق بس');
  ok(/creditRequestedCard\(s\)/.test(APP) && /penalty_pct_per_month/.test(APP), 'CR-01: أرقام الآجل في شاشة الإعدادات');

  H.done();
})().catch((e) => { console.error('ERR', (e && e.stack) || e); process.exit(1); });
