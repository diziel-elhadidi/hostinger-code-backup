'use strict';
// test/match-pay-terms-1229.test.js — MATCH-PAY-TERMS-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: مطابقة شروط الدفع بين طلب العميل والناقل. التيست بيقيس الدوال النقية اللي بتحكم القرار:
//   تحويل نص الشرط لكود ونِسب · قلب المطابقة (سلفة/صبر/طريقة دفع) · الترتيب · قراءة شروط الناقل من تاريخه.
// مفيش قاعدة ولا سيرفر في التيست: كل الحالات من بيانات ثابتة.
const P = require('../paytermsmatch');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

// ---------- ١) تحويل شروط العميل ----------
(function clientTerms() {
  const cash = P.normalizeClientTerm('نقدي');
  ok('«نقدي» = CASH ومفيش سلفة', cash.code === 'CASH' && cash.advance === 0, cash);
  ok('«نقدي» الترجمة موجودة (عربي/إنجليزي)', cash.ar === 'نقدي' && cash.en === 'Cash', { ar: cash.ar, en: cash.en });

  const dep = P.normalizeClientTerm('عربون');
  ok('«عربون» = ١٠٪ قبل التحرك · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ', dep.code === 'DEPOSIT' && dep.advance === 10 && dep.load === 50 && dep.unload === 40, dep);

  const net = P.normalizeClientTerm({ pay_terms: 'آجل 30', credit_days: 30 });
  ok('«آجل 30» = NET و٣٠ يوم', net.code === 'NET' && net.days === 30, net);

  const netFromText = P.normalizeClientTerm('آجل 45');
  ok('الأيام بتتقرا من نص الشرط لو مفيش عمود credit_days', netFromText.days === 45, netFromText);

  const inst = P.normalizeClientTerm('أقساط');
  ok('«أقساط» = INSTALLMENTS', inst.code === 'INSTALLMENTS', inst);
})();

// ---------- ٢) قلب المطابقة ----------
(function scoring() {
  const client = P.normalizeClientTerm('عربون');   // سلفة ١٠٪

  const good = P.scoreFit(client, { advance_pct: 0, tolerance_days: 0 });
  ok('ناقل من غير سلفة = مطابق ودرجة ١٠٠', good.verdict === 'OK' && good.score === 100, good);

  const greedy = P.scoreFit(client, { advance_pct: 25, tolerance_days: 30 });
  ok('ناقل بيطلب سلفة ٢٥٪ والعميل بيدفع ١٠٪ = مرفوض', greedy.verdict === 'BLOCKED' && greedy.score === 0, greedy);
  ok('سبب الرفض مكتوب بالعربي والإنجليزي', greedy.reasons[0].code === 'ADVANCE' && !!greedy.reasons[0].ar && !!greedy.reasons[0].en, greedy.reasons[0]);

  const shortPatience = P.scoreFit(P.normalizeClientTerm({ pay_terms: 'آجل 30' }), { advance_pct: 0, tolerance_days: 10 });
  ok('صبر الناقل ١٠ يوم والعميل ٣٠ = محتاج موافقة', shortPatience.verdict === 'NEEDS_APPROVAL', shortPatience);
  ok('الفرق بين الصبر والأجل مذكور بالظبط (٢٠ يوم)', shortPatience.reasons[0].values.gap === 20, shortPatience.reasons[0]);
  ok('النقص بينقّص الدرجة (أقل من ١٠٠ وأكبر من صفر)', shortPatience.score < 100 && shortPatience.score > 0, shortPatience.score);

  const exact = P.scoreFit(P.normalizeClientTerm('آجل 15'), { advance_pct: 0, tolerance_days: 15 });
  ok('صبر الناقل مساوي للأجل = مطابق', exact.verdict === 'OK' && exact.reasons.length === 0, exact);

  const method = P.scoreFit({ pay_terms: 'نقدي', pay_method: 'شيك' }, { advance_pct: 0, tolerance_days: 0, methods: ['تحويل بنكي'] });
  ok('طريقة دفع العميل مش مقبولة عند الناقل = مرفوض', method.verdict === 'BLOCKED' && method.reasons.some((r) => r.code === 'METHOD'), method);

  const onTime = P.scoreFit(client, { advance_pct: 0, tolerance_days: 0, on_time_rate: 1 });
  ok('نسبة الالتزام بتزوّد الدرجة (بحد أقصى ١٠٠)', onTime.score === 100, onTime.score);
})();

// ---------- ٣) الترتيب ----------
(function ranking() {
  const ranked = P.rankCarriers('عربون', [
    { code: 'S3', name: 'ناقل مرفوض', terms: { advance_pct: 50, tolerance_days: 0 } },
    { code: 'S1', name: 'ناقل مطابق', terms: { advance_pct: 0, tolerance_days: 0 } },
    { code: 'S2', name: 'ناقل محتاج موافقة', terms: { advance_pct: 0, tolerance_days: 0, credit_days: 0 } },
  ]);
  ok('الترتيب بيرجّع كل الناقلين', ranked.length === 3, ranked.map((r) => r.code));
  ok('المطابق الأول', ranked[0].code === 'S1', ranked.map((r) => [r.code, r.verdict]));
  ok('المرفوض آخر واحد', ranked[2].code === 'S3' && ranked[2].verdict === 'BLOCKED', ranked.map((r) => [r.code, r.verdict]));
  ok('كل ناقل معاه حكم عربي وإنجليزي', ranked.every((r) => r.verdict_ar && r.verdict_en), ranked.map((r) => [r.verdict_ar, r.verdict_en]));

  const needs = P.rankCarriers(P.normalizeClientTerm({ pay_terms: 'آجل 30' }), [
    { code: 'A', terms: { advance_pct: 0, tolerance_days: 5 } },
    { code: 'B', terms: { advance_pct: 0, tolerance_days: 0 } },
  ]);
  ok('نفس الحكم: الأطول صبرًا الأول', needs[0].code === 'A', needs.map((r) => [r.code, r.tolerance_days]));
})();

// ---------- ٤) شروط الناقل من تاريخه ----------
(function historyTerms() {
  const fromHistory = P.carrierTermsOf({ code: 'S9', credit_days: 0, deferred_trips: 3, trips: 10 });
  ok('ناقل اتأجل دفعه قبل كده = صبر ١٥ يوم افتراضي', fromHistory.tolerance_days === 15, fromHistory);
  ok('نسبة الالتزام محسوبة من تاريخه', Math.abs(fromHistory.on_time_rate - 0.7) < 1e-9, fromHistory.on_time_rate);

  const fresh = P.carrierTermsOf({ code: 'S8', credit_days: 30, deferred_trips: 0, trips: 0 });
  ok('ناقل جديد بأجل مسجّل: الصبر من عموده', fresh.tolerance_days === 30, fresh);
  ok('ناقل من غير أي تاريخ = شروط غير معروفة (بيتقال صراحة)', fresh.known === true, fresh.known);
  const blank = P.carrierTermsOf({ code: 'S7' });
  ok('ناقل مفيهوش أي بيانات = known=false والسبب بيتقال', blank.known === false, blank);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('MATCH-PAY-TERMS-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
