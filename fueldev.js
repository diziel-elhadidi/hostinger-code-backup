'use strict';
// ============================================================================
// fueldev.js — تقرير انحراف استهلاك السولار (بند: تقرير انحراف استهلاك السولار)
//   لكل عربية: لتر/١٠٠كم من تعبئات الفترة (من أول قراءة عداد لآخر قراءة)،
//   والانحراف عن المعدل المرجعي، وتنبيه لما يعدّي الحد.
//
//   المرجع: fuel_cards.l_per_100 (الرقم المسجل للعربية) — وإن مكنش مسجل،
//   وسيط الأسطول في نفس الفترة (مش رقم مخترع، ومش متوسط مشوّه بعربية واحدة).
//
//   استعلام واحد بـGROUP BY — مش حلقة على العربيات: كل الحساب في SQL، والـJS
//   بيحسب نسبة الانحراف وبس. (الطلب: استعلام واحد، مش N+1.)
//
//   GET /api/fuel-deviation?from=YYYY-MM-DD&to=YYYY-MM-DD&threshold=15
//   POST /api/fuel-deviation/alerts   يحفظ تنبيهات الفترة (مرة لكل عربية/فترة)
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings, noTest: d.noTest };
  try { ensure(); } catch (e) { console.error('fueldev.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS fuel_dev_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, akey TEXT UNIQUE, truck TEXT, period TEXT,
    l_per_100 REAL, baseline REAL, deviation_pct REAL, threshold_pct REAL, reason TEXT,
    state TEXT NOT NULL DEFAULT 'مفتوح', created_at TEXT, seen_by TEXT, seen_at TEXT)`);
}
const r1 = (v) => (v == null ? null : Math.round(Number(v) * 10) / 10);
const r2 = (v) => (v == null ? null : Math.round(Number(v) * 100) / 100);

const DEFAULT_THRESHOLD = 15;   // نسبة الانحراف اللي بعدها تنبيه — بتتغير من الإعدادات/الطلب
function thresholdOf(v) {
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n;
  let s = null; try { s = (DB().getSettings && DB().getSettings()) || {}; } catch (e) { s = null; }
  const fromSettings = s && s.fueldev && Number(s.fueldev.threshold_pct);
  return Number.isFinite(fromSettings) && fromSettings > 0 ? fromSettings : DEFAULT_THRESHOLD;
}

// استعلام واحد: كل العربيات اللي عندها قراءتين عداد على الأقل في الفترة
const SQL = `
WITH per AS (
  SELECT truck, COUNT(*) AS n, SUM(liters) AS liters, SUM(total) AS egp,
         MIN(odometer) AS o1, MAX(odometer) AS o2
  FROM fuel_fills
  WHERE date >= ? AND date < ? AND odometer IS NOT NULL AND odometer > 0
  GROUP BY truck
), calc AS (
  SELECT truck, n, liters, egp, (o2 - o1) AS km,
         CASE WHEN (o2 - o1) > 0 THEN (liters * 100.0) / (o2 - o1) END AS lp100
  FROM per
  WHERE (o2 - o1) > 0
), ranked AS (
  SELECT truck, lp100, ROW_NUMBER() OVER (ORDER BY lp100) AS rn, COUNT(*) OVER () AS cnt FROM calc
), med AS (
  SELECT AVG(lp100) AS med FROM ranked WHERE rn IN ((cnt + 1) / 2, (cnt + 2) / 2)
)
SELECT c.truck, c.n, c.liters, c.egp, c.km, c.lp100,
       card.l_per_100 AS ref, COALESCE(card.l_per_100, med.med) AS baseline,
       CASE WHEN card.l_per_100 IS NOT NULL THEN 'card' ELSE 'fleet_median' END AS baseline_src
FROM calc c
LEFT JOIN fuel_cards card ON card.truck = c.truck
CROSS JOIN med
ORDER BY c.truck`;

function report(opts) {
  opts = opts || {};
  const x = DB(); ensure();
  const from = String(opts.from || '').slice(0, 10) || new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const to = String(opts.to || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const toEx = new Date(Date.parse(to + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
  const threshold = thresholdOf(opts.threshold);
  let rows = [];
  try { rows = x.db.prepare(SQL).all(from, toEx); } catch (e) { rows = []; }
  // 2026-12-27 (APPLY-DELTA): egp من حركات المحفظة لكل عربية على الفترة
  for (const r of rows) { try { r.egp = require('./fuel').walletEgp(r.truck, from, toEx); } catch (e) { r.egp = null; } }
  const out = rows.map(r => {
    const lp = r.lp100 == null ? null : Number(r.lp100);
    const base = r.baseline == null ? null : Number(r.baseline);
    const dev = (lp != null && base && base > 0) ? ((lp - base) / base) * 100 : null;
    return {
      truck: r.truck, fills: Number(r.n) || 0, liters: r2(r.liters), egp: r2(r.egp), km: r1(r.km),
      l_per_100: lp == null ? null : r1(lp),
      baseline: base == null ? null : r1(base),
      baseline_src: r.baseline_src,
      deviation_pct: dev == null ? null : r1(dev),
      over_threshold: dev != null && dev >= threshold
    };
  }).sort((a, b) => (b.deviation_pct == null ? -1e9 : b.deviation_pct) - (a.deviation_pct == null ? -1e9 : a.deviation_pct));
  const fleet = out.length ? r1(out.reduce((s, r) => s + (r.l_per_100 || 0), 0) / out.length) : null;
  return {
    from, to, threshold_pct: threshold, trucks: out.length,
    alerts: out.filter(r => r.over_threshold),
    fleet_avg_l_per_100: fleet,
    rows: out,
    note: out.length ? null : 'مفيش عربية عندها قراءتين عداد في الفترة — مفيش تقرير'
  };
}

// حفظ تنبيهات الفترة — مفتاح فريد لكل (عربية + فترة) فمفيش تكرار
function saveAlerts(opts) {
  const x = DB(); ensure();
  const rep = report(opts);
  const period = rep.from + '..' + rep.to;
  let created = 0;
  for (const a of rep.alerts) {
    const akey = 'fueldev:' + a.truck + ':' + period;
    const reason = 'استهلاك ' + a.l_per_100 + ' لتر/١٠٠كم مقابل مرجع ' + a.baseline + ' (' + (a.baseline_src === 'card' ? 'مسجل للعربية' : 'وسيط الأسطول') + ') — زيادة ' + a.deviation_pct + '%';
    try {
      const res = x.db.prepare('INSERT INTO fuel_dev_alerts(akey,truck,period,l_per_100,baseline,deviation_pct,threshold_pct,reason,state,created_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(akey) DO UPDATE SET l_per_100=excluded.l_per_100, baseline=excluded.baseline, deviation_pct=excluded.deviation_pct, threshold_pct=excluded.threshold_pct, reason=excluded.reason WHERE fuel_dev_alerts.state=\'مفتوح\'')
        .run(akey, a.truck, period, a.l_per_100, a.baseline, a.deviation_pct, rep.threshold_pct, reason, 'مفتوح', (x.now && x.now()) || new Date().toISOString());
      created++;
    } catch (e) { /* تنبيه واحد فشل مايوقفش الباقي */ }
  }
  return { period, threshold_pct: rep.threshold_pct, alerts: rep.alerts.length, saved: created };
}
function openAlerts() { try { ensure(); return DB().db.prepare("SELECT * FROM fuel_dev_alerts WHERE state='مفتوح' ORDER BY deviation_pct DESC LIMIT 100").all(); } catch (e) { return []; } }

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'fuel-deviation') return false;
  const role = String((u && u.role) || '');
  if (!['admin', 'reviewer', 'executive', 'operations', 'ops_mgr', 'accountant', 'fin_mgr', 'data', 'fleet_mgr'].includes(role)) throw forbid('تقرير استهلاك السولار للتشغيل والإدارة');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && p[1] === 'alerts') return send(res, 200, { rows: openAlerts() }), true;
  if (method === 'GET' && !p[1]) {
    return send(res, 200, report({ from: url.searchParams.get('from'), to: url.searchParams.get('to'), threshold: url.searchParams.get('threshold') })), true;
  }
  if (method === 'POST' && p[1] === 'alerts') { const b = await readBody(req); return send(res, 200, saveAlerts(b || {})), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, SQL, report, saveAlerts, openAlerts, thresholdOf, DEFAULT_THRESHOLD };
