'use strict';
// سجل أسعار السوق: كل سعر قيل من مورد أو عُرض على عميل أو ردّ به عميل يُسجَّل هنا سطرًا جديدًا.
//   السجل يزيد فقط: لا تعديل ولا حذف (قاعدة البيانات نفسها ترفض)، وبيانات السطر محفوظة داخله (الخط، البضاعة، الحمولة، اسم الطرف)
//   فبيفضل زي ما هو حتى لو الطلب اتلغى أو اتمسح أو الطرف اتغيّر اسمه. الغرض: معرفة أسعار السوق على كل خط مع الوقت.
//   GET /api/price-log?side=مورد|عميل&q=<بحث>&limit=  → الأسطر (الأحدث أولاً) + ملخص حسب الخط
//   من يرى ماذا: أسعار الموردين للإدارة والحسابات والأوبريشن، وأسعار العملاء للإدارة والحسابات والسيلز.
const M = require('./meta'); const D = require('./db'); const curOf = (v) => v || M.BASE_CUR;
const SUP = 'مورد', CLI = 'عميل';
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const sides = (u) => [...(['admin', 'executive'].includes(u.role) || u.role === 'operations' ? [SUP] : []), ...(['admin', 'executive'].includes(u.role) || u.role === 'sales' ? [CLI] : [])];   // 7 ديسمبر: المحاسب اتشال من سجل أسعار السوق

// f: سطر الطلب (كود أو صف). x: { party, price, basis, trucks, via, by, ref, final }
function add(side, kind, f, x) {
  if (typeof f === 'string') f = D.getRow('offers', f); if (!f || !(+x.price > 0)) return; const tons = +f.tons > 0 ? +f.tons : null; const basis = x.basis || 'للنقلة';
  const pallet = /بالت/.test(String(f.unit || '')) || basis === 'للبالتة'; const basis2 = pallet ? 'للبالتة' : basis; const perTruck = pallet ? null : (basis2 === 'للطن' ? (tons ? r2(x.price * tons) : null) : +x.price); const perTon = pallet ? null : (basis2 === 'للطن' ? +x.price : (tons ? r2(x.price / tons) : null));
  const party = x.party || (side === CLI ? f.client : null); const p = party ? D.getRow('parties', party) : null;
  const cur = curOf(side === CLI ? f.currency : f.s_currency);   // سعر العميل بعملة حسابه في الطلب، وسعر المورد بعملة حساب المورد
  // UJ-RT-1: نوع العربية يتسجل مع السعر — من غير النوع مفيش سعر مرجعي لكل مسار ونوع عربية
  D.db.prepare('INSERT INTO price_log(at,side,kind,party,party_name,offer,ref,from_place,to_place,cargo,tons,trucks,price,basis,per_truck,per_ton,via,by,final,currency,truck) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(D.now(), side, kind, party || null, p ? p.name : null, f.code, x.ref || null, f.from_place || null, f.to_place || null, f.cargo || null, tons, x.trucks ?? f.trucks_needed ?? null, +x.price, basis2, perTruck, perTon, x.via || null, x.by || null, x.final ? 1 : 0, cur === M.BASE_CUR ? null : cur, String(x.truck || f.truck_type || f.truck || '').trim() || null);
}

function list(u, url) {
  const allow = sides(u); const want = url.searchParams.get('side'); const use = allow.filter(s => !want || s === want); const q = norm(url.searchParams.get('q')); const limit = Math.min(2000, Math.max(1, +url.searchParams.get('limit') || 300));
  const counts = Object.fromEntries(allow.map(s => [s, D.db.prepare('SELECT COUNT(*) c FROM price_log WHERE side=?').get(s).c]));
  if (!use.length) return { sides: allow, counts, total: 0, rows: [], routes: [] };
  let rows = D.db.prepare(`SELECT * FROM price_log WHERE side IN (${use.map(() => '?').join(',')}) ORDER BY id DESC`).all(...use);
  if (u.role === 'sales' && !u.lead && u.id != null) { const SC = require('./scope'); rows = rows.filter(r => r.side !== CLI || SC.seeCode('parties', r.party, u)); }
  for (const r of rows) r.currency = curOf(r.currency);
  if (q) rows = rows.filter(r => [r.party_name, r.party, r.from_place, r.to_place, r.cargo, r.offer, r.ref, r.kind].some(v => norm(v).includes(q)));
  // ملخص حسب الخط: عدد الأسعار وأقل ومتوسط وأعلى سعر للطن (وللشاحنة) لكل جانب
  const g = new Map();
  for (const r of rows) { if (!r.from_place || !r.to_place) continue; const k = norm(r.from_place) + '>' + norm(r.to_place) + '>' + r.side + '>' + r.currency; const o = g.get(k) || g.set(k, { from_place: r.from_place, to_place: r.to_place, side: r.side, currency: r.currency, n: 0, _t: [], _k: [], last: r.at }).get(k); o.n++; if (r.per_ton != null) o._t.push(r.per_ton); if (r.per_truck != null) o._k.push(r.per_truck); }
  const st = (a) => a.length ? { min: Math.min(...a), avg: r2(a.reduce((x, y) => x + y, 0) / a.length), max: Math.max(...a) } : null;
  const routes = [...g.values()].map(o => ({ from_place: o.from_place, to_place: o.to_place, side: o.side, currency: o.currency, n: o.n, last: o.last, ton: st(o._t), truck: st(o._k) })).sort((a, b) => b.n - a.n || a.from_place.localeCompare(b.from_place)).slice(0, 200);
  return { sides: allow, counts, total: rows.length, rows: rows.slice(0, limit), routes };
}
// PH-13-F03: سعر مقترح للمسعّر = متوسط أسعار العملاء على نفس الخط في السجل (آخر 50 سعر بنفس العملة). اقتراح فقط، لا يُفرض.
function suggest(u, url) {
  if (!sides(u).includes(CLI)) return { n: 0 }; const from = norm(url.searchParams.get('from')), to = norm(url.searchParams.get('to')), cur = curOf(url.searchParams.get('cur') || null); if (!from || !to) return { n: 0 };
  const fake = new URL('http://x/?side=' + encodeURIComponent(CLI) + '&limit=2000'); const rows = list(u, fake).rows.filter(r => norm(r.from_place) === from && norm(r.to_place) === to && r.currency === cur && r.per_truck > 0).slice(0, 50);
  if (!rows.length) return { n: 0 }; const a = rows.map(r => r.per_truck); return { n: rows.length, avg: r2(a.reduce((x, y) => x + y, 0) / a.length), min: Math.min(...a), max: Math.max(...a), last: rows[0].at, currency: cur };
}
// ---------- UJ-RT-1: سعر مرجعي لكل مسار ونوع عربية ----------
// المرجع من مصدرين، بالترتيب: (١) قايمة الأسعار الرسمية لو فيها سطر للمسار والمقاس،
// (٢) سجل أسعار السوق (أسعار العملاء) على نفس المسار ونفس نوع العربية.
// مفيش رقم مخترع: مفيش بيانات = reference = null مع سبب مكتوب. والنوع بيفرّق السعر (12م مش 2م).
const stat = (a) => a.length ? { n: a.length, min: Math.min(...a), avg: r2(a.reduce((x, y) => x + y, 0) / a.length), max: Math.max(...a), last: a[0] } : null;
function marketRows(q) {
  const nf = norm(q.from), nt = norm(q.to), nk = norm(q.truck); const cur = curOf(q.currency);
  if (!nt) return [];
  let rows = [];
  try { rows = D.db.prepare('SELECT * FROM price_log WHERE side=? ORDER BY id DESC LIMIT 20000').all(CLI); } catch (e) { return []; }
  // نوع العربية شرط لما يتطلب: السعر اللي من غير نوع ما ينفعش يتحسب لنوع معيّن (كان بيخلط 12م بـ2م)
  return rows.filter(r => norm(r.to_place) === nt
    && (!nf || !r.from_place || norm(r.from_place) === nf)
    && (!nk ? true : norm(r.truck) === nk)
    && curOf(r.currency) === cur);
}
// سعر القايمة الرسمية لنفس المسار والمقاس — من pricelayer نفسه (نفس بوابة السعر)
function officialPrice(q) {
  try {
    const PLL = require('./pricelayer');
    const R = PLL.resolve({ to_place: q.to, origin: q.from, size: q.truck });
    if (!R || !R.matched) return { price: null, reason: R && R.reason ? R.reason : 'مفيش قايمة للوجهة دي' };
    if (R.needs_size) return { price: null, reason: 'الوجهة ليها أكتر من مقاس — حدد نوع العربية', sizes: R.needs_size };
    if (R.size_unknown) return { price: null, reason: 'المقاس ' + q.truck + ' مش موجود في القايمة', sizes: R.size_unknown };
    if (R.needs_origin) return { price: null, reason: 'أكتر من مكان تحميل — حدد مكان التحميل', origins: R.needs_origin };
    let price = null;
    if (String(R.type) === 'final') price = +PLL.applyFinal(R.floor_min, { list: R.list, currency: R.currency }).quoted_price;
    else if (String(R.type) === 'cost') price = +PLL.applyCost(R.floor_min, PLL.clientTypeOf({ client_id: q.client_id || null }).type, { list: R.list }).quoted_price;
    if (!(price > 0)) return { price: null, reason: 'قايمة ' + (R.list || '') + ' مفيهاش سعر محسوب', list: R.list || null };
    return { price: r2(price), list: R.list || null, list_name: R.list_name || null, unit: R.unit || null, size_condition: R.size_condition || null, type: R.type || null, currency: R.currency || curOf(null) };
  } catch (e) { return { price: null, reason: 'القايمة مش مقروءة: ' + String((e && e.message) || e).slice(0, 80) }; }
}
// المرجع لمسار ونوع عربية: القايمة الرسمية الأول، وبعدها سجل السوق
function reference(q) {
  const o = q || {}; const off = officialPrice(o); const rows = marketRows(o);
  const perTruck = rows.filter(r => r.per_truck != null && +r.per_truck > 0).map(r => +r.per_truck);
  const perTon = rows.filter(r => r.per_ton != null && +r.per_ton > 0).map(r => +r.per_ton);
  const mk = stat(perTruck);
  const source = off.price != null ? 'list' : (mk ? 'market' : null);
  return {
    from: o.from || null, to: o.to || null, truck: o.truck || null, currency: curOf(o.currency),
    reference: off.price != null ? off.price : (mk ? mk.avg : null), source,
    official: off.price != null ? off : null, official_why: off.price != null ? null : (off.reason || null),
    market: mk ? Object.assign({}, mk, { per_ton: stat(perTon) }) : null,
    rows: rows.length,
    rule: 'المرجع = سعر القايمة الرسمية لنفس المسار ونفس نوع العربية. مفيش قايمة = متوسط أسعار السوق المسجّلة على نفس المسار ونفس النوع. مفيش أي منهما = مفيش مرجع (مش صفر).',
  };
}
// مصفوفة مسار × نوع عربية: كل خلية فيها عدد الأسعار والمتوسط والمدى — من نفس السجلات
function matrix(opts) {
  const o = opts || {}; const limit = Math.min(2000, Math.max(1, +o.limit || 500));
  let rows = [];
  try { rows = D.db.prepare('SELECT from_place,to_place,truck,currency,per_truck,per_ton,at FROM price_log WHERE side=? ORDER BY id DESC LIMIT 20000').all(CLI); } catch (e) { rows = []; }
  const g = new Map();
  for (const r of rows) {
    if (!r.to_place) continue;
    const k = norm(r.from_place) + '>' + norm(r.to_place) + '>' + norm(r.truck) + '>' + curOf(r.currency);
    const x = g.get(k) || g.set(k, { from_place: r.from_place || null, to_place: r.to_place, truck: r.truck || null, currency: curOf(r.currency), _t: [], _k: [], last: r.at }).get(k);
    if (r.per_truck != null && +r.per_truck > 0) x._k.push(+r.per_truck);
    if (r.per_ton != null && +r.per_ton > 0) x._t.push(+r.per_ton);
  }
  const cells = [...g.values()].map(x => ({ from_place: x.from_place, to_place: x.to_place, truck: x.truck, currency: x.currency, last: x.last, truck_price: stat(x._k), ton_price: stat(x._t) }))
    .sort((a, b) => String(a.from_place || '').localeCompare(String(b.from_place || '')) || String(a.to_place).localeCompare(String(b.to_place)) || String(a.truck || '').localeCompare(String(b.truck || ''))).slice(0, limit);
  const trucks = [...new Set(cells.map(c => c.truck).filter(Boolean))];
  const routes = [...new Set(cells.map(c => (c.from_place || '') + '→' + c.to_place))];
  return { at: D.now(), cells, trucks, routes: routes.length, count: cells.length, note: 'كل خلية = مسار + نوع عربية + عملة. مفيش خلية بدون سعر مسجّل.' };
}

async function route(ctx) {
  const { res, url, p, method, u, send, forbid, nf } = ctx; if (p[0] !== 'price-log') return false;
  if (!sides(u).length) throw forbid('سجل أسعار السوق للإدارة والحسابات والأوبريشن والسيلز'); if (method === 'GET' && p[1] === 'suggest') return send(res, 200, suggest(u, url)), true;
  if (method === 'GET' && p[1] === 'reference') return send(res, 200, reference({ from: url.searchParams.get('from'), to: url.searchParams.get('to'), truck: url.searchParams.get('truck'), currency: url.searchParams.get('cur') })), true;   // UJ-RT-1
  if (method === 'GET' && p[1] === 'matrix') return send(res, 200, matrix({ limit: url.searchParams.get('limit') })), true;   // UJ-RT-1
  if (method !== 'GET' || p[1]) throw nf('سجل الأسعار للقراءة فقط: لا يُعدَّل ولا يُحذف');
  return send(res, 200, list(u, url)), true;
}

// ---------- UJ-RT-3: مقارنة سعر البيع بالمرجعي ----------
// المرجع من reference() (قايمة رسمية الأول، وبعدها السوق). مفيش مرجع = مفيش مقارنة وسبب مكتوب،
// مش صفر ومش رقم مخترع. التفاوت المسموح من الإعدادات (pricing.compare_tolerance_pct، افتراضي ٥٪).
function tolerancePct() {
  let t = null;
  try { const s = D.getSettings() || {}; t = s.pricing && s.pricing.compare_tolerance_pct; } catch (e) { t = null; }
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 5;
}
function compare(q, sell) {
  const o = q || {};
  const ref = reference(o);
  const tol = tolerancePct();
  const s = Number(sell);
  const hasSell = Number.isFinite(s) && s > 0;
  if (ref.reference == null) {
    return { ok: false, why: 'NO_REFERENCE', reason: ref.official_why || 'مفيش سعر مرجعي للمسار ونوع العربية دول',
      reference: null, source: null, sell: hasSell ? r2(s) : null, tolerance_pct: tol };
  }
  if (!hasSell) {
    return { ok: false, why: 'NO_SELL', reason: 'سعر البيع مطلوب عشان نقارن',
      reference: ref.reference, source: ref.source, sell: null, tolerance_pct: tol };
  }
  const diff = r2(s - ref.reference);
  const pct = r2((diff / ref.reference) * 100);
  let verdict = 'مطابق للمرجع';
  if (pct > tol) verdict = 'أعلى من المرجع';
  else if (pct < -tol) verdict = 'أقل من المرجع';
  return { ok: true, reference: ref.reference, source: ref.source, sell: r2(s), diff, pct, tolerance_pct: tol,
    verdict, market: ref.market, from: o.from || null, to: o.to || null, truck: o.truck || null, currency: curOf(o.currency) };
}

module.exports = { add, route, sides, SUP, CLI, reference, compare, tolerancePct, matrix, officialPrice };
