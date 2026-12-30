'use strict';
// test/vip-umbrella-1229.test.js — UJ-NEW-10 (٣٠ ديسمبر ٢٠٢٦)
// البند: شغل تحت مظلة ديزل — العميل ينشر، الوكلاء يقدّموا، والترسية على التكلفة الفعلية مش السعر لوحده.
// التيست بيقيس: ترتيب العروض (سعر + كلفة انتظار الفلوس) · الاستبعاد بأسبابه · الترجيح عند التساوي · خطة الصرف.
const V = require('../vipumbrella');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

const bids = [
  { bidder: 'AG-1', price: 10000, payout_days: 0, rating: 4.5 },
  { bidder: 'AG-2', price: 9500, payout_days: 30, rating: 4.5 },   // أرخص بس بياخد فلوسه بعد ٣٠ يوم
  { bidder: 'AG-3', price: 12000, payout_days: 0, rating: 4.9 },
  { bidder: 'AG-4', price: 8000, payout_days: 0, rating: 2 },       // رخيص بس تقييمه واطي
  { bidder: 'AG-5', price: 0, payout_days: 0, rating: 4 },          // من غير سعر
];

(function ranking() {
  const r = V.rankBids(bids, { client_days: 0, min_rating: 3, day_cost_pct: 1 });
  ok('اترشح ٣ عروض واستبعد ٢', r.counts.ranked === 3 && r.counts.rejected === 2, r.counts);
  ok('الفائز AG-1: أرخص سعرًا AG-2 بس كلفة انتظاره غلبته', r.winner.bidder === 'AG-1', r.ranked.map((x) => [x.bidder, x.total_cost]));
  const ag2 = r.ranked.find((x) => x.bidder === 'AG-2');
  ok('AG-2 الأرخص سعرًا (٩٥٠٠) بس الأغلى تكلفة (١٢٣٥٠ بعد ٣٠ يوم)', ag2.price === 9500 && ag2.carry_cost === 2850 && ag2.total_cost === 12350, ag2);
  ok('AG-2 معلَّم إن شروطه أطول من العميل', ag2.terms_ok === false && ag2.note_ar && ag2.note_en, ag2);
  ok('التقييم الواطي مستبعد بسبب BELOW_RATING', r.rejected.some((x) => x.bidder === 'AG-4' && x.code === 'BELOW_RATING'), r.rejected);
  ok('من غير سعر مستبعد بسبب NO_PRICE', r.rejected.some((x) => x.bidder === 'AG-5' && x.code === 'NO_PRICE'), r.rejected);
  ok('كل سبب مكتوب عربي وإنجليزي', r.rejected.every((x) => x.ar && x.en), r.rejected);
})();

(function clientTermsMatter() {
  // لو العميل نفسه بيدفع بعد ٣٠ يوم، فرق AG-2 بيبقى صفر
  const r = V.rankBids(bids, { client_days: 30, min_rating: 3, day_cost_pct: 0.1 });
  const ag2 = r.ranked.find((x) => x.bidder === 'AG-2');
  ok('شروط العميل ٣٠ يوم = مفيش كلفة انتظار على AG-2', ag2.carry_cost === 0 && ag2.total_cost === 9500, ag2);
  ok('وبقى الفائز', r.winner.bidder === 'AG-2', r.ranked.map((x) => [x.bidder, x.total_cost]));
})();

(function tieBreak() {
  const r = V.rankBids([
    { bidder: 'B-1', price: 10000, payout_days: 0, rating: 4 },
    { bidder: 'B-2', price: 10000, payout_days: 0, rating: 4.8 },
  ], { client_days: 0, min_rating: 0 });
  ok('نفس السعر = الأعلى تقييم يفوز', r.winner.bidder === 'B-2', r.ranked);
})();

(function docs() {
  const r = V.rankBids([{ bidder: 'D-1', price: 5000, rating: 5, docs_complete: false }], { require_docs: true });
  ok('مستندات ناقصة = مستبعد لما الشرط مفعّل', r.rejected.some((x) => x.code === 'MISSING_DOCS'), r.rejected);
  const r2 = V.rankBids([{ bidder: 'D-1', price: 5000, rating: 5, docs_complete: false }], { require_docs: false });
  ok('ومن غير الشرط بيدخل عادي', r2.ranked.length === 1, r2);
})();

(function payout() {
  const p = V.payoutSchedule(10000, { deposit: 10, after_load: 50, before_unload: 40 });
  ok('عربون ١٠٪ = ١٠٠٠', p.rows[0].amount === 1000 && p.rows[0].pct === 10, p.rows[0]);
  ok('بعد التحميل ٥٠٪ = ٥٠٠٠', p.rows[1].amount === 5000, p.rows[1]);
  ok('قبل التفريغ ٤٠٪ = ٤٠٠٠', p.rows[2].amount === 4000, p.rows[2]);
  ok('المجموع = الإجمالي بالظبط', p.amount_sum === 10000 && p.total === 10000, p);
  ok('النسب ١٠٠٪ = valid', p.valid === true && p.pct_sum === 100, p);
  const bad = V.payoutSchedule(1000, { deposit: 10, after_load: 50, before_unload: 30 });
  ok('نسب مجموعها ٩٠٪ = مش valid', bad.valid === false, bad.pct_sum);
  const odd = V.payoutSchedule(1000.07, { deposit: 10, after_load: 50, before_unload: 40 });
  ok('التقريب مايضيّعش قرش — المجموع = الإجمالي', Math.abs(odd.amount_sum - 1000.07) < 0.011, odd.amount_sum);
  ok('كل بند صرف مكتوب عربي وإنجليزي', p.rows.every((x) => x.ar && x.en), p.rows);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('UJ-NEW-10 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
