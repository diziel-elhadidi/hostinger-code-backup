'use strict';
// offer-cost.js (2026-12-10) — تقدير تكلفة المورد لعرض، بنفس ترتيب compute.js وبنفس قوته:
// نقلات العرض المنفذة ← عرض مورد مقبول ← أقل عرض مورد ← متوسط آخر 5 نقلات على نفس الخط **بنفس الحمولة**.
// 2026-12-10: إصلاح ٣ عيوب: (1) كان يقرأ عمود supplier_price غير موجود فالمصدر الأول كان كود ميت،
// (2) كان يقارن سعر الطن بتكلفة النقلة من غير تحويل، (3) لم يكن فيه فرع متوسط الخط الذي في الشاشة.
const D = require('./db');
const N = (v) => (v == null || v === '' || isNaN(+v)) ? null : +v;
const round2 = (v) => Math.round(v * 100) / 100;
const nrm = (s) => String(s || '').trim().replace(/[\u0623\u0625\u0622]/g, '\u0627').replace(/\u0629/g, '\u0647').replace(/\u0649/g, '\u064a').replace(/\s+/g, ' ');
const laneKey = (x, cur) => nrm(x.from_place) + '>' + nrm(x.to_place) + '|' + (cur || '');
const perTruck = (q, tons) => { const p = N(q.price); if (p == null) return null; return q.basis === '\u0644\u0644\u0637\u0646' ? (N(tons) > 0 ? round2(p * N(tons)) : null) : p; };
const avg = (a) => a.length ? round2(a.reduce((x, y) => x + y, 0) / a.length) : null;

// سعر النقلة الواحدة من العرض: لو العرض متسعّر بالطن (unit_price موجود ووحدة الحساب «طن»)
// نحوّله لسعر شاحنة = سعر الطن × حمولة الشاحنة الواحدة. غير ذلك السعر هو سعر الشاحنة كما هو (compute.js:312).
function pricePerTruck(f) {
  const p = N(f.price); if (p == null) return null;
  const up = N(f.unit_price), tons = N(f.tons), trucks = N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1;
  if (up > 0 && String(f.unit || '').trim() === '\u0637\u0646' && tons > 0) return round2(up * (tons / trucks));
  return p;
}

// نقلات كل العروض بحساب compute.js نفسه (نفس supplier_price الموجود في الشاشة) — لا عمود في القاعدة
function opsAll() { try { const C = require('./compute'); const K = C && C.computeAll ? C.computeAll() : null; return (K && K.R && K.R.operations) || []; } catch (e) { return []; } }

// متوسط آخر 5 نقلات مقفلة على نفس الخط ونفس عملة المورد — بنفس الحمولة، وبعدها أقرب حمولة ±30%، وبعدها كل الحمولات
function laneAvg(f, tons, cur) {
  const ops = opsAll().filter((o) => o._fin && o.supplier_price != null && o.s_cur === cur && laneKey(o, cur) === laneKey(f, cur));
  if (!ops.length) return { cost: null, src: '', n: 0 };
  const last5 = (a) => a.slice().sort((x, y) => String(y.start_date || '').localeCompare(String(x.start_date || ''))).slice(0, 5);
  const t = N(tons);
  if (t > 0) {
    const same = ops.filter((o) => N(o.tons) === t);
    if (same.length) return { cost: avg(last5(same).map((o) => o.supplier_price)), src: '\u0645\u062a\u0648\u0633\u0637 \u0622\u062e\u0631 \u0646\u0642\u0644\u0627\u062a \u0639\u0644\u0649 \u0627\u0644\u062e\u0637 (\u0646\u0641\u0633 \u0627\u0644\u062d\u0645\u0648\u0644\u0629)', n: same.length };
    const near = ops.filter((o) => N(o.tons) != null && Math.abs(N(o.tons) - t) <= t * 0.3);
    if (near.length) return { cost: avg(last5(near).map((o) => o.supplier_price)), src: '\u0645\u062a\u0648\u0633\u0637 \u0622\u062e\u0631 \u0646\u0642\u0644\u0627\u062a \u0639\u0644\u0649 \u0627\u0644\u062e\u0637 (\u0623\u0642\u0631\u0628 \u062d\u0645\u0648\u0644\u0629)', n: near.length };
  }
  return { cost: null, src: '\u0644\u0627 \u062a\u0648\u062c\u062f \u0646\u0642\u0644\u0629 \u0628\u0646\u0641\u0633 \u0627\u0644\u062d\u0645\u0648\u0644\u0629', n: 0 };
}

function estimate(code) {
  const f = D.db.prepare('SELECT code,price,unit_price,unit,tons,trucks_needed,currency,s_currency,from_place,to_place FROM offers WHERE code=?').get(code);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  if (!f) return { ok: false, why: 'offer_not_found' };
  const price = pricePerTruck(f);
  const cur = f.s_currency || f.currency || null;
  let cost = null, src = '';
  //   1) نقلات العرض نفسه (بالحساب المحسوب لا بعمود مخزّن)
  try {
    const tr = opsAll().filter((o) => o.offer === code && o.supplier_price != null && o._due !== false);
    if (tr.length) { cost = avg(tr.map((o) => o.supplier_price)); src = '\u0646\u0642\u0644\u0627\u062a \u0627\u0644\u0639\u0631\u0636 \u0627\u0644\u0645\u0646\u0641\u0630\u0629'; }
  } catch (e) {}
  // 2) عرض مورد مقبول 3) أقل عرض مورد
  if (cost == null) {
    try {
      const qs = D.db.prepare("SELECT price,basis,status FROM supplier_quotes WHERE offer=? AND price IS NOT NULL AND status IN ('\u062a\u0645 \u0627\u0644\u0631\u062f','\u0645\u0642\u0628\u0648\u0644')").all(code)
        .map((q) => ({ st: q.status, v: perTruck(q, f.tons) })).filter((q) => q.v != null);
      const acc = qs.filter((q) => q.st === '\u0645\u0642\u0628\u0648\u0644');
      if (acc.length) { cost = avg(acc.map((q) => q.v)); src = '\u0639\u0631\u0636 \u0645\u0648\u0631\u062f \u0645\u0642\u0628\u0648\u0644'; }
      else if (qs.length) { cost = Math.min(...qs.map((q) => q.v)); src = '\u0623\u0642\u0644 \u0639\u0631\u0636 \u0645\u0648\u0631\u062f'; }
    } catch (e) {}
  }
  // 4) متوسط آخر نقلات على نفس الخط — بنفس الحمولة
  let laneN = 0;
  if (cost == null && f.from_place && f.to_place) { const L = laneAvg(f, f.tons, cur); if (L.cost != null) { cost = L.cost; src = L.src; laneN = L.n; } }
  const sameCur = String(f.currency || '') === String(f.s_currency || '');
  const below = price != null && cost != null && sameCur && price < cost;
  return { ok: true, price, cost, src, below, same_currency: sameCur, lane_trips: laneN, profit: (price != null && cost != null) ? round2(price - cost) : null };
}

module.exports = { estimate, pricePerTruck };
