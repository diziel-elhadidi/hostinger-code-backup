'use strict';
// CR-04 — كود الشيت (ذاكرة ديزل): test/cr-4-penalty-per-day.test.js
// ============================================================================
// test/cr-4-penalty-per-day.test.js — السطر ٤: الغرامة
// قرار محمد ١١:٠٥م: الغرامة = النسبة ÷ ٣٠ × عدد أيام التأخير، على المبلغ المتأخر بس.
// المدخل: ١٠٠٬٠٠٠ متأخرة ١٢ يوم، النسبة ٢٪ في الشهر.
// المخرج المتوقع: ٨٠٠ (مش ٢٬٠٠٠ شهر كامل) · توزيع ٦٤٠ للمورد والباقي لديزل والوكيل · سلّم ٣/٧/١٥/٣٠.
// ============================================================================
const H = require('./_evharness').boot('CR-04');
const CR = require('../credit-requested');
const S = require('./_crseed');
const ctx = S.seed(H);
const ok = H.ok;

(async () => {
  const c = CR.cfg();
  ok(c.penalty_pct_per_month === 2 && c.penalty_days_base === 30 && c.supplier_share_pct === 80, 'CR-04: النسبة ٢٪ و٣٠ يوم والمورد ٨٠٪ من الإعدادات', c);

  const p = CR.penaltyAmount(100000, 12);
  ok(p.amount === 800, 'CR-04: ١٠٠٬٠٠٠ متأخرة ١٢ يوم = ٨٠٠ (٢٪ ÷ ٣٠ × ١٢)', p);
  ok(p.pct === 0.8, 'CR-04: النسبة الفعلية ٠٫٨٪ مش ٢٪', p.pct);
  ok(p.split.supplier === 640 && p.split.dzl + p.split.agent === 160, 'CR-04: التوزيع ٦٤٠ للمورد و١٦٠ لديزل والوكيل', p.split);
  ok(CR.penaltyAmount(100000, 0).amount === 0, 'CR-04: صفر يوم تأخير = صفر غرامة');
  ok(CR.penaltyAmount(100000, 1).amount === 66.67, 'CR-04: يوم واحد = ٦٦٫٦٧', CR.penaltyAmount(100000, 1).amount);
  ok(CR.penaltyAmount(100000, 30).amount === 2000, 'CR-04: ٣٠ يوم = شهر واحد بالظبط = ٢٬٠٠٠', CR.penaltyAmount(100000, 30).amount);

  ok(CR.ladderStage(2) === 0 && CR.ladderStage(3) === 3 && CR.ladderStage(7) === 7 && CR.ladderStage(15) === 15 && CR.ladderStage(40) === 30,
    'CR-04: سلّم التحصيل ٣ / ٧ / ١٥ / ٣٠ يوم', [2, 3, 7, 15, 40].map((d) => CR.ladderStage(d)));

  // على المبلغ المتأخر بس: مستخلص ٣٠٠٬٠٠٠ اتحصل منه ٢٠٠٬٠٠٠ ⇒ المتأخر ١٠٠٬٠٠٠
  await S.approveLimit(H, ctx, 'C1', 500000);
  const mk = await H.call('POST', '/api/credit-requested/statements', { cookie: ctx.ck.adm, body: { client: 'C1', from: '2026-12-01', to: '2026-12-31' } });
  const code = mk.json.code;
  // ٢٦ ديسمبر: المستخلص بقى ببنود (خدمة ٢٬٢٠٠ + إداري ٣٪) — بنحصل الصافي ناقص ١٠٠٬٠٠٠ عشان الفاضل يفضل ١٠٠٬٠٠٠
  const net = mk.json.net;
  ok(net > 300000 && mk.json.lines.every((l) => l.service > 0 && l.admin_fee > 0), 'CR-04: صافي المستخلص فيه بنود الخدمة والإداري فوق السعر', net);
  await H.call('POST', '/api/credit-requested/statements/' + code + '/approve', { cookie: ctx.ck.c1, body: { on: '2026-12-01' } });
  const col = await H.call('POST', '/api/credit-requested/statements/' + code + '/collect', { cookie: ctx.ck.adm, body: { amount: net - 100000 } });
  ok(col.status === 200 && col.json.remaining === 100000, 'CR-04: اتحصل ٢٠٠٬٠٠٠ والفاضل ١٠٠٬٠٠٠', col.json);

  const pv = await H.call('GET', '/api/credit-requested/statements/' + code + '/penalty?as_of=2027-02-11', { cookie: ctx.ck.adm });
  ok(pv.status === 200, 'CR-04: حساب الغرامة من الـAPI', pv.status);
  ok(pv.json.outstanding === 100000 && pv.json.overdue === 100000, 'CR-04: المستحق ١٠٠٬٠٠٠ (الصافي ناقص المتحصل) والمتأخر = المستحق لأن الميعاد عدّى', [pv.json.outstanding, pv.json.overdue]);
  ok(pv.json.days_late === 12, 'CR-04: ١٢ يوم من أول يوم بعد ميعاد الدفع (٣٠ يناير → ١١ فبراير)', pv.json.days_late);
  ok(pv.json.amount === 800, 'CR-04: الغرامة ٨٠٠ على المتأخر بس', pv.json.amount);
  ok(pv.json.split.supplier === 640 && pv.json.split.dzl + pv.json.split.agent === 160, 'CR-04: التوزيع من نفس الحساب', pv.json.split);
  ok(pv.json.stage === 7, 'CR-04: السلّم وقف على ٧ يوم', pv.json.stage);

  // النسبة من الإعدادات مش من الكود
  const set = await H.call('PUT', '/api/settings', { cookie: ctx.ck.adm, body: { credit_requested: { penalty_pct_per_month: 3 } } });
  ok(set.status === 200, 'CR-04: النسبة اتغيرت من شاشة الإعدادات', set.status);
  ok(CR.penaltyAmount(100000, 12).amount === 1200, 'CR-04: نفس المعادلة بالنسبة الجديدة = ١٢٠٠', CR.penaltyAmount(100000, 12));
  ok(CR.penaltyAmount(100000, 12).pct === 1.2, 'CR-04: ٣٪ ÷ ٣٠ × ١٢ = ١٫٢٪', CR.penaltyAmount(100000, 12).pct);

  // قرار محمد ١١:٤٢م: مفيش ضريبة على الغرامة «لحد ما المحاسب يقول غير كده» — القرار معلّق عنده ومسجّل
  const own = H.user('own-cr4', 'admin');
  H.ins('owner_accounts', { username: 'own-cr4' });
  const ckO = H.sess(own);
  await H.call('PUT', '/api/settings', { cookie: ckO, body: { vat_rate: 14, credit_requested: { penalty_pct_per_month: 2 } } });
  const pNoVat = CR.penaltyAmount(100000, 12);
  ok(pNoVat.amount === 800 && pNoVat.vat === undefined, 'CR-04: الغرامة من غير ضريبة — الضريبة ١٤٪ في الإعدادات والغرامة زي ما هي (٨٠٠)', pNoVat);
  const pv2 = await H.call('GET', '/api/credit-requested/statements/' + code + '/penalty?as_of=2027-02-11', { cookie: ctx.ck.adm });
  ok(pv2.json.amount === 800 && pv2.json.vat === undefined, 'CR-04: شاشة الغرامة مابتضيفش ضريبة على الغرامة', pv2.json && pv2.json.amount);
  const dec = ctx.db.prepare("SELECT title,status,owner FROM dept_decisions WHERE dept='accountant' AND title LIKE '%ضريبة%' ORDER BY id DESC").get();
  ok(!!dec && dec.status === 'مسودة' && /المحاسب/.test(String(dec.owner || '')), 'CR-04: القرار مسجّل معلّق عند المحاسب (قرارات الحسابات)', dec);

  H.done();
})().catch((e) => { console.error('ERR', (e && e.stack) || e); process.exit(1); });
