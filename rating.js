'use strict';
// تقييم القوة والالتزام للعملاء والموردين والسائقين: درجة من 100 مبنية على حركة النظام نفسها، مع سبب كل عامل.
//   العامل اللي مفيش عليه بيانات كفاية بيتشال من المتوسط (مش بيتحسب صفر)، واللي مالوش أي حركة بيفضل من غير تقييم.
//   العميل : السداد 35 + حجم الشغل 20 + تحويل العروض 15 + الاستمرارية 10 + المشاكل 10 + تعطيل السيارات 10
//   المورد : الالتزام بالميعاد 30 + القدرة (شاحنات وسائقين جاهزين) 20 + المشاكل 20 + الرد على طلبات الأسعار 15 + إثبات التسليم 15
//   السائق : الالتزام بالميعاد 35 + المشاكل 25 + الخبرة معانا 15 + إثبات التسليم 15 + الرخصة 7 + تحليل المخدرات 5 (اختياري: بيرفع التوثيق، واللي مش رافعه بيتشال من المتوسط)
//   GET /api/rating?kind=clients|suppliers|drivers[&code=]
const M = require('./meta'); const D = require('./db');
const LABEL = (s) => s == null ? '' : s >= 80 ? 'قوي' : s >= 60 ? 'جيد' : s >= 40 ? 'متوسط' : 'ضعيف';
const pct = (a, b) => b ? Math.round(a / b * 100) : null;
const steps = (n, table) => { for (const [min, v] of table) if (n >= min) return v; return 0; };
const finish = (fac) => { const tw = fac.reduce((a, f) => a + f.w, 0); const score = tw ? Math.round(fac.reduce((a, f) => a + f.v * f.w, 0) / tw) : null; return { score, label: LABEL(score), factors: fac }; };

function fill(c, h) {
  const { R, today } = c; const { dayDiff, N } = h; const recent = (d, days) => !!d && dayDiff(today, String(d).slice(0, 10)) <= days;
  const opsBy = (key) => { const m = new Map(); for (const o of R.operations) { const k = o[key]; if (k) (m.get(k) || m.set(k, []).get(k)).push(o); } return m; };
  const byClient = opsBy('client'), bySupplier = opsBy('supplier'), byDriver = opsBy('driver'); const opMap = c.maps.ops;
  // المشاكل في آخر 180 يوم: بلاغات عجز غير مرفوضة + نزاعات وحوادث
  const prob = { client: new Map(), supplier: new Map(), driver: new Map() }; const bump = (m, k) => { if (k) m.set(k, (m.get(k) || 0) + 1); };
  for (const x of R.shortages || []) { if (!recent(x.date, 180) || x.status === 'مرفوض') continue; const o = opMap.get(x.operation); if (!o) continue; if (N(x.s_amount) > 0 || x.status === 'بانتظار القرار') { bump(prob.supplier, o.supplier); bump(prob.driver, o.driver); } }
  for (const x of R.incidents || []) { if (!recent(x.date, 180)) continue; const o = opMap.get(x.operation); const p = x.party ? c.maps.par.get(x.party) : null;
    if (p) bump(p.type.startsWith('عميل') ? prob.client : prob.supplier, p.code); else if (o) bump(prob.supplier, o.supplier); if (o && (!p || !p.type.startsWith('عميل'))) bump(prob.driver, o.driver); }
  for (const o of R.operations) if (o.client_ok === 'مرفوض' && recent(o.start_date, 180)) bump(prob.supplier, o.supplier);   // العميل رفض السيارة المرشّحة
  const probV = (n) => Math.max(0, 100 - 25 * n); const probWhy = (n) => n ? `${n} مشكلة مسجلة في آخر 6 شهور (عجز / نزاع / حادث)` : 'لا توجد مشاكل مسجلة في آخر 6 شهور';
  // طلبات عروض الأسعار للموردين
  const sq = new Map(); try { for (const q of D.db.prepare('SELECT supplier,status,replied_at FROM supplier_quotes').all()) { const s = sq.get(q.supplier) || sq.set(q.supplier, { asked: 0, replied: 0, withdrew: 0 }).get(q.supplier); if (q.status === 'ملغى' && !q.replied_at) continue; s.asked++; if (q.replied_at) s.replied++; if (q.status === 'انسحب المورد') s.withdrew++; } } catch {}
  const offersBy = new Map(); for (const f of R.offers) if (f.client) (offersBy.get(f.client) || offersBy.set(f.client, []).get(f.client)).push(f);
  const trucksBy = new Map(); for (const t of R.trucks) if (t.supplier) (trucksBy.get(t.supplier) || trucksBy.set(t.supplier, []).get(t.supplier)).push(t);
    const onTime = (list) => { const f = list.filter(o => o._fin && o._due && (o.on_time === 'نعم' || o.on_time === 'لا')); return { n: f.length, ok: f.filter(o => o.on_time === 'نعم').length }; };
  const podOf = (list) => { const f = list.filter(o => o._fin && o._due); return { n: f.length, ok: f.filter(o => o._pod > 0).length }; };
  // 2026-12-16 (قرار محمد عبر Main): تحليل المخدرات اختياري — الشهادة المعتمدة السارية بترفع درجة توثيق السواق،
  //   واللي مش رافعها العامل بيتشال من المتوسط (مش بيتحسب صفر). شهادة منتهية أو مرفوضة أو من غير تاريخ = مش محسوبة.
  const drugOk = new Map();
  try {
    const t0 = today;
    for (const r of D.db.prepare("SELECT ref_code, expiry, review FROM attachments WHERE entity='drivers' AND kind='شهادة تحليل مخدرات'").all()) {
      if (String(r.review || '') !== 'معتمد') continue;
      const ex = String(r.expiry || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ex) || ex < t0) continue;
      const k = String(r.ref_code || ''); if (k && (!drugOk.has(k) || ex > drugOk.get(k))) drugOk.set(k, ex);
    }
  } catch (e) {}
  const set = (x, r) => { x.power = r.score; x.power_label = r.label; x._power = r.score == null ? null : r; };
  for (const p of R.parties) {
    const fac = [];
    if (p.type.startsWith('عميل')) {
      const mine = (byClient.get(p.code) || []).filter(o => o._due); const last90 = mine.filter(o => recent(o.start_date, 90));
      const figs = (p._cur ? [...p._cur.values()] : [p]).filter(f => f.invoiced > 0);   // كل عملة رصيدها لوحدها: التقييم على أسوأ عملة
      if (figs.length) { const sc = (f) => f.balance <= 0 ? 100 : f.overdue <= 0 ? 85 : Math.round(85 * (1 - Math.min(1, f.overdue / f.balance))); let v = Math.min(...figs.map(sc)); if (p.credit_status === 'تجاوز الحد') v = Math.max(0, v - 25); const noBal = figs.every(f => f.balance <= 0), noOver = figs.every(f => f.balance <= 0 || f.overdue <= 0);
        fac.push({ k: 'pay', l: 'السداد', w: 35, v, fin: true, why: noBal ? 'لا يوجد رصيد مستحق عليه' : noOver ? 'رصيده لم يحل موعده' : 'عليه مبالغ متأخرة عن الاستحقاق' + (p.credit_status === 'تجاوز الحد' ? ' وتجاوز حد الائتمان' : '') }); }
      if (mine.length) fac.push({ k: 'volume', l: 'حجم الشغل', w: 20, v: steps(last90.length, [[11, 100], [6, 80], [3, 60], [1, 40]]), why: `${last90.length} نقلة في آخر 90 يوم، و${mine.length} نقلة إجمالاً` });
      const fs = offersBy.get(p.code) || []; const won = fs.filter(f => f.status === 'تم الاتفاق').length, lost = fs.filter(f => ['مرفوض', 'ملغي'].includes(f.status)).length;
      if (won + lost >= 2) fac.push({ k: 'convert', l: 'تحويل العروض لشغل', w: 15, v: pct(won, won + lost), why: `اتفق على ${won} عرض من ${won + lost}` });
      if (mine.length) { const since = p.last_op ? dayDiff(today, p.last_op) : null; fac.push({ k: 'activity', l: 'الاستمرارية', w: 10, v: since === null ? 10 : since <= 30 ? 100 : since <= 60 ? 70 : since <= 90 ? 40 : 10, why: since === null ? 'لا توجد نقلات' : `آخر نقلة منذ ${since} يوم` }); }
      if (mine.length) { const n = prob.client.get(p.code) || 0; fac.push({ k: 'problems', l: 'المشاكل', w: 10, v: probV(n), why: probWhy(n) }); }      try {   // twoway-rating-v1: تقييم السواقين للعميل بيدخل في الجدارة الائتمانية (٣ تقييمات على الأقل في آخر ٦ شهور)
        const ts = require('./twoway').starsOf('client', p.code);
        if (ts && ts.n >= 3) fac.push({ k: 'stars', l: 'تقييم السواقين', w: 10, v: ts.v, why: `${ts.n} تقييم من السواقين، المتوسط ${ts.avg} من 5` });
      } catch (e) {}

      const done = mine.filter(o => o._fin); if (done.length >= 2) { const det = done.filter(o => (o._det_on && N(o.det_days) > 0) || o._det_hours_hit).length; fac.push({ k: 'detention', l: 'تعطيل السيارات', w: 10, v: Math.round(100 * (1 - det / done.length)), why: det ? `عطّل السيارة في ${det} نقلة من ${done.length}` : 'لا توجد عطلات على نقلاته' }); }
    } else if (p.type === 'مورد') {
      const mine = (bySupplier.get(p.code) || []).filter(o => o._due); const ot = onTime(mine);
      if (ot.n) fac.push({ k: 'ontime', l: 'الالتزام بالميعاد', w: 30, v: pct(ot.ok, ot.n), why: `${ot.ok} من ${ot.n} نقلة في الميعاد` });
      const ts = (trucksBy.get(p.code) || []).filter(t => (t.approval || 'معتمد') === 'معتمد' && t.status !== 'خارج الخدمة'), ready = ts.filter(t => t.license_status !== 'منتهي');
      if (ts.length || mine.length) fac.push({ k: 'capacity', l: 'القدرة (الشاحنات الجاهزة)', w: 20, v: steps(ready.length, [[10, 100], [4, 80], [2, 60], [1, 40]]), why: `${ready.length} شاحنة جاهزة بترخيص ساري` + (ts.length > ready.length ? `، و${ts.length - ready.length} شاحنة ترخيصها منتهي` : '') });   // السائق مش تابع لمورد، فالقدرة بالشاحنات فقط
      if (mine.length) { const n = prob.supplier.get(p.code) || 0; fac.push({ k: 'problems', l: 'المشاكل', w: 20, v: probV(n), why: probWhy(n) }); }
      const q = sq.get(p.code); if (q && q.asked >= 2) fac.push({ k: 'quotes', l: 'الرد على طلبات الأسعار', w: 15, v: Math.max(0, pct(q.replied, q.asked) - 20 * q.withdrew), why: `ردّ على ${q.replied} طلب من ${q.asked}` + (q.withdrew ? `، وانسحب بعد القبول ${q.withdrew} مرة` : '') });
      const pd = podOf(mine); if (pd.n) fac.push({ k: 'pod', l: 'إثبات التسليم', w: 15, v: pct(pd.ok, pd.n), why: `إثبات التسليم مرفوع على ${pd.ok} نقلة من ${pd.n}` });
      if (!mine.length && !(q && q.asked >= 2)) { set(p, { score: null, label: '', factors: [] }); continue; }   // مورد من غير نقلات ولا ردود: مفيش بيانات كفاية للحكم عليه
    }
    set(p, fac.length ? finish(fac) : { score: null, label: '', factors: [] });
  }
  for (const d of R.drivers) {
    const mine = (byDriver.get(d.code) || []).filter(o => o._due); const fac = []; if (!mine.length) { set(d, { score: null, label: '', factors: [] }); continue; }
    const ot = onTime(mine); if (ot.n) fac.push({ k: 'ontime', l: 'الالتزام بالميعاد', w: 35, v: pct(ot.ok, ot.n), why: `${ot.ok} من ${ot.n} نقلة في الميعاد` });
    const n = prob.driver.get(d.code) || 0; fac.push({ k: 'problems', l: 'المشاكل', w: 25, v: probV(n), why: probWhy(n) });    try {   // twoway-rating-v1: تقييم العملاء للسواق بيدخل في تقييم القوة والالتزام (٣ تقييمات على الأقل في آخر ٦ شهور)
      const ts = require('./twoway').starsOf('driver', d.code);
      if (ts && ts.n >= 3) fac.push({ k: 'cstars', l: 'تقييم العملاء', w: 15, v: ts.v, why: `${ts.n} تقييم من العملاء، المتوسط ${ts.avg} من 5` });
    } catch (e) {}

    const done = mine.filter(o => o._fin).length; fac.push({ k: 'experience', l: 'الخبرة معانا', w: 15, v: steps(done, [[30, 100], [15, 85], [6, 70], [2, 50], [1, 35]]), why: `${done} نقلة مسلّمة` });
    const pd = podOf(mine); if (pd.n) fac.push({ k: 'pod', l: 'إثبات التسليم', w: 15, v: pct(pd.ok, pd.n), why: `إثبات التسليم مرفوع على ${pd.ok} نقلة من ${pd.n}` });
    fac.push({ k: 'license', l: 'رخصة القيادة', w: 7, v: d.license_status === 'سارية' ? 100 : d.license_status === 'تنتهي قريباً' ? 60 : d.license_status === 'منتهية' ? 0 : 40, why: 'الرخصة: ' + (d.license_status || 'غير مسجل') });
    if (drugOk.has(String(d.code || ''))) fac.push({ k: 'drug', l: 'تحليل المخدرات', w: 5, v: 100, why: 'شهادة تحليل مخدرات معتمدة سارية حتى ' + drugOk.get(String(d.code || '')) });
    set(d, finish(fac));
  }
}
// ما يراه المستخدم: عامل السداد وسببه للماليات والمبيعات فقط
const viewOf = (x, fin) => x._power ? { score: x._power.score, label: x._power.label, factors: x._power.factors.filter(f => !f.fin || fin).map(f => ({ l: f.l, w: f.w, v: f.v, why: f.why })) } : null;
async function route({ res, url, p, method, u, send, forbid, nf }) {
  if (p[0] !== 'rating' || method !== 'GET') return false; if (u.role === 'accountant') throw forbid('تقييم الأطراف مش من شغل الحسابات'); const K = require('./compute'); const SC = require('./scope'); const c = K.computeAll(); const kind = String(url.searchParams.get('kind') || ''); const code = String(url.searchParams.get('code') || '');
  const fin = M.FINANCE.includes(u.role) || u.role === 'sales'; const E = M.entities; const can = (e) => require('./roles').allows(u, E[e], 'read');
  const KINDS = { clients: ['parties', (x) => x.type.startsWith('عميل')], suppliers: ['parties', (x) => x.type === 'مورد'], drivers: ['drivers', () => true] }; const def = KINDS[kind]; if (!def) throw nf();
  if (!can(def[0]) || (def[0] === 'parties' && !SC.partySides(u).includes(kind))) throw forbid('التقييم ده مش من شغل قسمك');
  const row = (x) => Object.assign({ code: x.code, name: x.name, sub: def[0] === 'drivers' ? (x.last_plate ? 'آخر شاحنة: ' + x.last_plate : '') : (x.type || ''), rated: !!x._power }, viewOf(x, fin) || { score: null, label: '', factors: [] });
  let rows = c.R[def[0]].filter(x => def[1](x) && SC.see(def[0], x, u, c)); if (code) { const x = rows.find(r => r.code === code); if (!x) throw nf(); return send(res, 200, row(x)), true; }
  rows = rows.map(row).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name, 'ar'));
  const rated = rows.filter(r => r.rated); return send(res, 200, { kind, rows, summary: { total: rows.length, rated: rated.length, strong: rated.filter(r => r.score >= 80).length, weak: rated.filter(r => r.score < 40).length, avg: rated.length ? Math.round(rated.reduce((a, r) => a + r.score, 0) / rated.length) : null } }), true;
}
const tabs = (u) => { const SC = require('./scope'); const E = M.entities; const s = SC.partySides(u); return [...(require('./roles').allows(u, E.parties, 'read') && s.includes('clients') ? ['clients'] : []), ...(require('./roles').allows(u, E.parties, 'read') && s.includes('suppliers') ? ['suppliers'] : []), ...(require('./roles').allows(u, E.drivers, 'read') ? ['drivers'] : [])]; };
module.exports = { fill, route, viewOf, tabs, LABEL };
