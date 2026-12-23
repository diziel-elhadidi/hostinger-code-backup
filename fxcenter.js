'use strict';
// مركز العملات — مواصفة وكيل الداشبورد، معتمدة من Main 2026-12-10.
// GET  /api/fin/currency?test=0|1&from=YYYY-MM-DD&to=YYYY-MM-DD&currency=USD&page=1&size=50
// POST /api/fin/currency/rate  { currency, rate_date, rate_to_egp, note }
// قاعدة إلزامية: ممنوع جمع عملتين بسعر ١. أي عملة ليس لها سعر => total_egp = null لا صفر.
// الرقم الذي يخرج هذا حركة دفتر لا صافي ربح.

const D = require('./db');

const EGP_SET = ['EGP', 'LE', 'L.E', 'جنيه', 'جنية', 'ج.م', 'ج.م.'];

function q(req) {
  try { return new URL(req.url, 'http://x').searchParams; } catch (e) { return new URLSearchParams(); }
}
function iso(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null; }
function num(v, dflt) { const n = Number(v); return Number.isFinite(n) ? n : dflt; }
function r2(n) { return n == null ? null : Math.round(Number(n) * 100) / 100; }

// كل صفوف v_fin_by_currency لعملة/بيئة، مع تحويل total_egp لـnull عندما لا يوجد سعر
// 2026-12-23 (بند SCHEMA-MISSING-COLUMNS-29): الـview ده معرّف في schema.sql بس db.js بينادي
// schemaboot.applyOn(db,{schema:false}) — يعني الـviews ما بتتنفّذش أبدًا، فشاشة العملات كانت بتقع.
let _viewReady = false;
function ensureView() {
  if (_viewReady) return; _viewReady = true;
  try { D.db.exec(`CREATE VIEW IF NOT EXISTS v_fin_by_currency AS
WITH x AS (
  SELECT currency_code, is_test, net, net_egp, rate_date_used,
    CASE WHEN COALESCE(void,'')='نعم' THEN 1 ELSE 0 END AS is_void,
    CASE WHEN COALESCE(void,'')<>'نعم' AND COALESCE(review,'') NOT IN ('بانتظار الاعتماد','مرفوض') THEN 1 ELSE 0 END AS is_live
  FROM v_ledger_unified
)
SELECT currency_code, is_test,
  COUNT(*) AS n_rows,
  SUM(is_live) AS n_counted,
  ROUND(SUM(CASE WHEN is_live=1 THEN net ELSE 0 END),2) AS total_original,
  ROUND(SUM(CASE WHEN is_live=1 AND net_egp IS NOT NULL THEN net ELSE 0 END),2) AS covered_original,
  ROUND(SUM(CASE WHEN is_live=1 AND net_egp IS NULL THEN net ELSE 0 END),2) AS uncovered_original,
  ROUND(SUM(CASE WHEN is_live=1 THEN COALESCE(net_egp,0) ELSE 0 END),2) AS total_egp,
  SUM(CASE WHEN is_live=1 AND net_egp IS NULL THEN 1 ELSE 0 END) AS n_uncovered,
  ROUND(SUM(CASE WHEN is_void=1 THEN net ELSE 0 END),2) AS void_total,
  MIN(CASE WHEN is_live=1 THEN rate_date_used END) AS first_rate_date,
  MAX(CASE WHEN is_live=1 THEN rate_date_used END) AS last_rate_date,
  CASE WHEN SUM(CASE WHEN is_live=1 AND net_egp IS NULL THEN 1 ELSE 0 END) > 0 THEN 'ناقص' ELSE 'مكتمل' END AS fx_status,
  CASE WHEN SUM(CASE WHEN is_live=1 AND net_egp IS NULL THEN 1 ELSE 0 END) > 0 THEN 0 ELSE 1 END AS included_in_unified
FROM x GROUP BY currency_code, is_test;`); } catch (e) { try { console.error('fxcenter: v_fin_by_currency — ' + e.message); } catch (x) {} }
}

function centers(isTest, currency) {
  ensureView();
  const sql = "SELECT currency_code, is_test, n_rows, n_counted, total_original, covered_original, uncovered_original, total_egp, n_uncovered, void_total, first_rate_date, last_rate_date, fx_status, included_in_unified FROM v_fin_by_currency WHERE is_test = ?" + (currency ? " AND currency_code = ?" : "") + " ORDER BY currency_code";
  const args = currency ? [isTest, currency] : [isTest];
  const rows = D.db.prepare(sql).all(...args);
  return rows.map((r) => ({
    currency_code: r.currency_code,
    n_rows: r.n_rows,
    n_live: r.n_counted,
    total_original: r2(r.total_original),
    total_egp: (r.n_counted > 0 && r.n_uncovered === r.n_counted) ? null : r2(r.total_egp),
    first_rate_date: r.first_rate_date || null,
    last_rate_date: r.last_rate_date || null,
    fx_status: r.fx_status,
    included_in_unified: !!r.included_in_unified,
    //     حقول مساعدة للتفسير (لا بديل عن المطلوب)
    n_uncovered: r.n_uncovered,
    uncovered_original: r2(r.uncovered_original),
    void_total: r2(r.void_total),
  }));
}

// الأسعار التي استُخدمت فعلًا في الجمع — لكل عملة ولكل تاريخ سعر
function ratesUsed(isTest, from, to) {
  const w = ["is_test = ?", "COALESCE(void,'') = ''", "COALESCE(review,'') NOT IN ('بانتظار الاعتماد','مرفوض')", "currency_code IS NOT NULL", "currency_code <> 'EGP'", "net_egp IS NOT NULL"];
  const a = [isTest];
  if (from) { w.push('date >= ?'); a.push(from); }
  if (to) { w.push('date <= ?'); a.push(to); }
  return D.db.prepare("SELECT currency_code AS currency, rate_used AS rate, rate_date_used AS rate_date, COUNT(*) AS n_rows, ROUND(SUM(net),2) AS net_original, ROUND(SUM(net_egp),2) AS net_egp FROM v_ledger_unified WHERE " + w.join(' AND ') + " GROUP BY currency_code, rate_used, rate_date_used ORDER BY currency_code, rate_date_used DESC").all(...a);
}

function details(isTest, from, to, currency, page, size) {
  const w = ['is_test = ?'];
  const a = [isTest];
  if (from) { w.push('date >= ?'); a.push(from); }
  if (to) { w.push('date <= ?'); a.push(to); }
  if (currency) { w.push('currency_code = ?'); a.push(currency); }
  const where = w.join(' AND ');
  const total = D.db.prepare("SELECT COUNT(*) AS n FROM v_ledger_unified WHERE " + where).get(...a).n;
  const rows = D.db.prepare("SELECT code, date, type, party, net, currency, currency_code, rate_used, rate_date_used, fx_status, net_egp, void FROM v_ledger_unified WHERE " + where + " ORDER BY date DESC, id DESC LIMIT ? OFFSET ?").all(...a, size, (page - 1) * size);
  return { page, size, total, rows: rows.map((r) => ({ code: r.code, date: r.date, type: r.type, party: r.party, net: r2(r.net), currency: r.currency, currency_code: r.currency_code, rate_used: r.rate_used, rate_date_used: r.rate_date_used, fx_status: r.fx_status, net_egp: r2(r.net_egp), void: r.void })) };
}

function build(req, isTest) {
  const sp = q(req);
  const from = iso(sp.get('from')), to = iso(sp.get('to'));
  const currency = (sp.get('currency') || '').trim().toUpperCase() || null;
  const page = Math.max(1, num(sp.get('page'), 1) | 0);
  const size = Math.min(500, Math.max(1, num(sp.get('size'), 50) | 0));
  const cs = centers(isTest, currency);
  const included = cs.filter((c) => c.included_in_unified);
  const excluded = cs.filter((c) => !c.included_in_unified);
  const totalEgp = included.length ? r2(included.reduce((s, c) => s + (c.total_egp == null ? 0 : c.total_egp), 0)) : null;
  const complete = excluded.length === 0 && cs.length > 0;
  return {
    centers: cs,
    unified: {
      total_egp: complete ? totalEgp : (excluded.length === cs.length ? null : totalEgp),
      complete,
      warning: complete ? null : 'الرقم الموحَّد ناقص: فيه عملات غير داخلة فيه (انظر excluded) — لا تعرضه كرقم نهائي',
      rates_used: ratesUsed(isTest, from, to),
      excluded: excluded.map((c) => ({ currency_code: c.currency_code, total_original: c.total_original, reason: c.fx_status })),
    },
    details: details(isTest, from, to, currency, page, size),
    meta: { from: from || null, to: to || null, currency, is_test: isTest, kind: 'حركة دفتر — لا صافي ربح' },
  };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'fin' || p[1] !== 'currency') return false;
  if (!u) throw forbid('سجّل الدخول');
  { const SC = require('./scope'), EX = require('./extras'); if (!(SC.top(u) || SC.moneyBoss(u) || EX.isFin(u))) throw forbid('مركز العملات للإدارة والمالية بس'); }
  const sp = q(req);
  const isTest = /^(1|true)$/i.test(String(sp.get('test') || '')) ? 1 : 0;

  if (p[2] === 'rate' && method === 'POST') {
    const SC = require('./scope');
    if (!SC.top(u)) throw forbid('تسجيل سعر إقفال للإدارة بس');
    let body = {};
    try { body = await readBody(req); } catch (e) { throw bad('جسم الطلب غير مقروء'); }
    const cur = String((body && body.currency) || '').trim().toUpperCase();
    const rateDate = iso(body && body.rate_date);
    const rate = Number(body && body.rate_to_egp);
    const note = body && body.note ? String(body.note).slice(0, 300) : null;
    if (!cur) throw bad('العملة مطلوبة');
    if (EGP_SET.map((x) => x.toUpperCase()).includes(cur)) throw bad('الجنيه دائماً ١ ولا يُسجَّل في fx_rates');
    if (!rateDate) throw bad('تاريخ السعر مطلوب بصيغة YYYY-MM-DD');
    if (!Number.isFinite(rate) || rate <= 0) throw bad('السعر لازم يكون رقم أكبر من صفر');
    const dup = D.db.prepare('SELECT id FROM fx_rates WHERE currency = ? AND rate_date = ?').get(cur, rateDate);
    if (dup) { const e = new Error('يوجد سعر مسجَّل بالفعل للعملة ' + cur + ' بتاريخ ' + rateDate); e.status = 409; throw e; }
    D.db.prepare('INSERT INTO fx_rates (currency, rate_date, rate_to_egp, set_by, note, is_test) VALUES (?,?,?,?,?,?)').run(cur, rateDate, rate, u.username, note, isTest);
    try { D.audit(u.username, 'fx_rate_set', 'fx_rates', cur + '@' + rateDate, { rate, note, is_test: isTest }); } catch (e) {}
    return send(res, 200, { ok: true, currency: cur, rate_date: rateDate, rate_to_egp: rate, set_by: u.username, is_test: isTest }), true;
  }

  if (method !== 'GET') return false;
  return send(res, 200, build(req, isTest)), true;
}

module.exports = { route, build };
