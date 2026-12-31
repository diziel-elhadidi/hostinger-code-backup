'use strict';
const AP = require('./approval');
// تحليل الأسعار والأرباح (داخل التسعير): بيقرأ عروض العملاء وعروض الموردين والنقلات المنفذة لكل خط، ويقترح تعديلات على السعر.
//   لا يخزّن شيئًا: كل الأرقام مشتقة من الطلبات والعروض (offers) وعروض الموردين (supplier_quotes) والنقلات (operations).
//   نسبة الربح في النظام كله = الربح ÷ تكلفة المورد. المستهدف = عمولة ديزل على عروض الموردين من الإعدادات.
//   GET /api/price-analysis   (الإدارة والحسابات)
const M = require('./meta'); const D = require('./db'); const K = require('./compute');
const { N, round2 } = K;
const nrm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const avg = (a) => a.length ? round2(a.reduce((x, y) => x + y, 0) / a.length) : null;
const up50 = (x) => Math.ceil(x / 50 - 1e-9) * 50, down50 = (x) => Math.floor(x / 50 + 1e-9) * 50;
const p100 = (x) => Math.round(x * 1000) / 10;
const m0 = (x) => Math.round(N(x)).toLocaleString('en-US');   // مبلغ في نص الاقتراح: جنيه صحيح بفواصل الآلاف
const OPEN = ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض'];

// MONEY-PATH-NO-CANCEL-FILTER: تقارير الفلوس كانت بتجمع client_price للنقلات الملغاة كمان،
// فالإيراد والربح متضخّمين (٣٢٢٬٢٥٠ ج على برود). النقلة الملغاة مش شغل منفذ ومش إيراد.
function liveTrips(ops) {
  const OF = require('./opsfilter');
  return (Array.isArray(ops) ? ops : []).filter((o) => o && o._due && !o._fx && o.client_price != null && o.supplier_price != null && !OF.isCancelled(o));
}

function build() {
  const c = K.computeAll(); const { R } = c; const S = c.S; const target = M.quoteMarkup(S); const tp = p100(target);
  const routes = new Map(); const rOf = (x) => { if (!x.from_place || !x.to_place) return null; const k = nrm(x.from_place) + '>' + nrm(x.to_place); return routes.get(k) || routes.set(k, { from_place: x.from_place, to_place: x.to_place, cp: [], agreed: [], last: null, won: 0, lost: 0, open: 0, sp: [], sup: new Map(), trips: 0, act: [] }).get(k); };
  const ok = (x) => AP.isApproved(x);
  let fxOffers = 0, fxTrips = 0;   // شغل بعملة غير الجنيه: خارج التحليل (لا تحويل بين العملات)
  for (const f of R.offers) { if (!ok(f)) continue; if (f._fx) { fxOffers++; continue; } const r = rOf(f); if (!r) continue; const pr = N(f.price);
    if (f.status === 'تم الاتفاق') r.won++; else if (f.status === 'مرفوض') r.lost++; else if (OPEN.includes(f.status)) r.open++;
    if (pr > 0) { r.cp.push(pr); if (f.status === 'تم الاتفاق') r.agreed.push(pr); if (!r.last || (f.date || '') >= r.last.date) r.last = { date: f.date || '', price: pr }; } }
  const addS = (r, sup, v) => { if (!(v > 0)) return; r.sp.push(v); const a = r.sup.get(sup) || r.sup.set(sup, []).get(sup); a.push(v); };
  try { for (const q of D.db.prepare("SELECT offer,supplier,status,price,basis FROM supplier_quotes WHERE price IS NOT NULL AND status IN ('تم الرد','مقبول','غير مختار')").all()) { const f = c.maps.off.get(q.offer); if (!f || f._fx) continue; const r = rOf(f); if (!r) continue; addS(r, q.supplier, q.basis === 'للطن' ? (N(f.tons) > 0 ? round2(q.price * N(f.tons)) : 0) : q.price); } } catch (e) { try { require('./procsafe').note('silent_read_failed', e, { where: 'analysis.js:32' }); } catch (z) { console.error('analysis.js:32: قراءة فشلت في السكوت'); } }
  for (const o of R.operations) { if (!o._due) continue; if (o._fx) { fxTrips++; continue; } const r = rOf(o); if (!r) continue; r.trips++; if (o.supplier_price != null) addS(r, o.supplier, o.supplier_price); if (o.margin != null && o.supplier_price > 0) r.act.push(o.margin / o.supplier_price); }
  const tipsOf = (x) => { const t = []; const add = (level, text) => t.push({ level, text }); const decided = x.won + x.lost;
    if (x.s_avg == null) { add('info', 'لا يوجد سعر مورد مسجَّل على هذا الخط. اطلب عروض أسعار من الموردين لتعرف تكلفتك.'); return t; }
    if (x.c_ref == null) { add('info', `لا يوجد سعر عميل مسجل على هذا الخط. بمتوسط تكلفة المورد ${m0(x.s_avg)} يكون سعر العميل المقترح ${m0(up50(x.s_avg * (1 + target)))} جنيهًا للشاحنة.`); return t; }
    if (x.exp_pct < 0) add('bad', `سعر العميل (${m0(x.c_ref)}) أقل من متوسط تكلفة المورد (${m0(x.s_avg)}). ارفع السعر لـ ${m0(up50(x.s_avg * (1 + target)))} جنيه على الأقل.`);
    else if (x.exp_pct < target - 1e-9) add('warn', `نسبة الربح ${p100(x.exp_pct)}% أقل من المستهدف ${tp}%. ارفع سعر العميل لـ ${m0(up50(x.s_avg * (1 + target)))} جنيه، أو اتفاوض مع الموردين على ${m0(down50(x.c_ref / (1 + target)))} جنيه.`);
    if (decided >= 3 && x.win_rate < 0.4 && x.exp_pct > target + 0.1) add('info', `بتكسب ${x.won} عرض من ${decided} بس، ونسبة الربح ${p100(x.exp_pct)}% عالية. جرّب تنزل السعر لـ ${m0(up50(x.s_avg * (1 + (x.exp_pct + target) / 2)))} جنيه.`);
    if (decided >= 3 && x.win_rate >= 0.8 && x.exp_pct >= 0 && x.exp_pct <= target + 0.05) add('info', `تكسب ${x.won} عرض من ${decided} على هذا الخط. السوق متقبّل سعرك، جرّب رفعه إلى ${m0(up50(x.c_ref * 1.05))} جنيه.`);
    if (x.act_pct != null && x.act_pct < target - 1e-9) add(x.act_pct < 0 ? 'bad' : 'warn', `النقلات المنفذة على الخط ربحها الفعلي ${p100(x.act_pct)}% أقل من المستهدف ${tp}%. راجع سعر المورد أو ارفع سعر العميل.`);
    if (x.suppliers === 1) add('info', 'مورد واحد فقط سعّر هذا الخط. اطلب عروضًا من موردين آخرين للمقارنة.');
    else if (x.suppliers >= 2 && x.s_min > 0 && x.s_max / x.s_min >= 1.25) add('info', `فرق كبير بين أسعار الموردين (من ${m0(x.s_min)} إلى ${m0(x.s_max)} جنيه).` + (x.cheapest ? ` أرخص مورد: ${x.cheapest.name}.` : ''));
    if (!t.length) add('ok', `الخط ماشي كويس: نسبة الربح ${p100(x.exp_pct)}% فوق المستهدف ${tp}%.`);
    return t; };
  const rows = [...routes.values()].map(r => { const decided = r.won + r.lost; const sups = [...r.sup.entries()].map(([code, a]) => ({ code, name: (c.maps.par.get(code) || {}).name || code, price: avg(a) })).sort((a, b) => a.price - b.price);
    const x = { from_place: r.from_place, to_place: r.to_place, offers: r.won + r.lost + r.open, won: r.won, lost: r.lost, open: r.open, win_rate: decided ? r.won / decided : null, c_avg: avg(r.cp), c_agreed: avg(r.agreed), c_last: r.last ? r.last.price : null,
      s_n: r.sp.length, s_avg: avg(r.sp), s_min: r.sp.length ? Math.min(...r.sp) : null, s_max: r.sp.length ? Math.max(...r.sp) : null, suppliers: sups.length, cheapest: sups[0] || null, trips: r.trips, act_pct: r.act.length ? r.act.reduce((a, b) => a + b, 0) / r.act.length : null };
    x.c_ref = x.c_agreed ?? x.c_avg; x.exp_pct = x.c_ref != null && x.s_avg > 0 ? (x.c_ref - x.s_avg) / x.s_avg : null; x.tips = tipsOf(x); x.level = x.tips.some(t => t.level === 'bad') ? 'bad' : x.tips.some(t => t.level === 'warn') ? 'warn' : x.tips.some(t => t.level === 'ok') ? 'ok' : 'info'; return x; })
    .sort((a, b) => ({ bad: 0, warn: 1, info: 2, ok: 3 })[a.level] - ({ bad: 0, warn: 1, info: 2, ok: 3 })[b.level] || (b.offers + b.trips) - (a.offers + a.trips)).slice(0, 150);
  // العروض المفتوحة: الربح المتوقع لكل عرض واقتراح عليه
  const offers = R.offers.filter(f => ok(f) && !f._fx && OPEN.includes(f.status)).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id).slice(0, 80).map(f => { const price = N(f.price) > 0 ? N(f.price) : null; let level = 'ok', tip = '';
    if (price == null) { level = 'info'; tip = f.exp_cost != null ? `العرض بدون سعر. بتكلفة المورد المتوقعة ${m0(f.exp_cost)} يكون السعر المقترح ${m0(up50(f.exp_cost * (1 + target)))} جنيهًا للشاحنة.` : 'العرض من غير سعر ولا تكلفة مورد. اطلب عروض الموردين أو استخدم الحاسبة.'; }
    else if (f.exp_cost == null) { level = 'info'; tip = 'لا توجد تكلفة مورد متوقعة. اطلب عروض أسعار من الموردين قبل تثبيت السعر.'; }
    else if (f.exp_pct < 0) { level = 'bad'; tip = `العرض بخسارة ${m0(round2(-f.exp_profit))} جنيه للشاحنة. ارفع السعر لـ ${m0(up50(f.exp_cost * (1 + target)))} جنيه على الأقل.`; }
    else if (f.exp_pct < target - 1e-9) { level = 'warn'; tip = `نسبة الربح ${p100(f.exp_pct)}% أقل من المستهدف ${tp}%. السعر المقترح ${m0(up50(f.exp_cost * (1 + target)))} جنيه للشاحنة.`; }
    else tip = `نسبة الربح ${p100(f.exp_pct)}% فوق المستهدف ${tp}%.`;
    return { code: f.code, date: f.date, client_name: f.client_name || '', from_place: f.from_place || '', to_place: f.to_place || '', status: f.status, deal: f.deal, trucks: N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1, price, exp_cost: f.exp_cost, exp_src: f.exp_src, exp_profit: f.exp_profit, exp_pct: f.exp_pct, exp_capital: f.exp_capital, level, tip }; });
  // النقلات: الربح الفعلي ونسبته، ورأس المال حسب نوع الشغلانة
  const live = liveTrips(R.operations);   // MONEY-PATH-NO-CANCEL-FILTER: النقلة الملغاة مش إيراد
  const deals = M.DEALS.map(d => { const l = live.filter(o => o.deal === d); const rev = round2(l.reduce((a, o) => a + o.client_price, 0)), cost = round2(l.reduce((a, o) => a + o.supplier_price, 0)), profit = round2(l.reduce((a, o) => a + N(o.margin), 0)); const direct = d === M.DEALS[0];
    return { deal: d, direct, trips: l.length, revenue: rev, cost, profit, pct: cost > 0 ? profit / cost : null, capital_open: direct ? round2(l.filter(o => o.crem > 0).reduce((a, o) => a + o.supplier_price, 0)) : 0, tied: direct ? round2(l.reduce((a, o) => a + Math.max(0, N(o.samt) + N(o._others) - N(o.camt)), 0)) : 0 }; });
  const trips = live.slice().sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '') || b.id - a.id).slice(0, 60).map(o => ({ code: o.code, date: o.start_date, client_name: o.client_name || '', supplier_name: o.supplier_name || '', from_place: o.from_place || '', to_place: o.to_place || '', deal: o.deal, client_price: o.client_price, supplier_price: o.supplier_price, margin: o.margin, pct: o.margin_pct, capital: o.capital, level: o.margin < 0 ? 'bad' : o.margin_pct != null && o.margin_pct < target - 1e-9 ? 'warn' : 'ok' }));
  const _smp = ((D.getSettings() || {}).pricing || {}).sample || null;   // عيّنة الكشوف: الشاشة لازم تقول إن الأرقام على عيّنة
  let _resp = null; try { _resp = require('./quotes').responseStats(); } catch (e) { _resp = null; }   // UJ-RP-5: متوسط زمن رد الموردين في التقرير
  return { sample: _smp, target, response: _resp, fx: { offers: fxOffers, trips: fxTrips }, routes: rows, offers, deals, trips, counts: { routes: rows.length, need: rows.filter(r => r.level === 'bad' || r.level === 'warn').length, offers_low: offers.filter(o => o.level === 'bad' || o.level === 'warn').length, trips_low: trips.filter(t => t.level !== 'ok').length } };
}
async function route({ res, p, method, u, send, forbid }) {
  if (p[0] !== 'price-analysis') return false; if (!M.FINANCE.includes(u.role)) throw forbid('تحليل الأسعار والأرباح للإدارة والحسابات');
  if (method === 'GET' && !p[1]) return send(res, 200, build()), true; return false;
}
module.exports = { route, build, liveTrips };
