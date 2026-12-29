'use strict';
// مركز العملات — مواصفة وكيل الداشبورد، معتمدة من Main 2026-12-10.
// GET  /api/fin/currency?test=0|1&from=YYYY-MM-DD&to=YYYY-MM-DD&currency=USD&page=1&size=50
// POST /api/fin/currency/rate  { currency, rate_date, rate_to_egp, note }
// قاعدة إلزامية: ممنوع جمع عملتين بسعر ١. أي عملة ليس لها سعر => total_egp = null لا صفر.
// الرقم الذي يخرج هذا حركة دفتر لا صافي ربح.

const D = require('./db');

const EGP_SET = ['EGP', 'LE', 'L.E', 'جنيه', 'جنية', 'ج.م', 'ج.م.'];

// FX-CENTER-VIEWS-MISSING (بند 37): مركز العملات بيقرا من v_fin_by_currency وv_ledger_unified،
// والتعريفين في schema.sql:3547-3596 — بس الإقلاع بينفّذ schemaboot بـ{schema:false} (أعمدة بس)،
// فقاعدة موجودة (زي برود) عمرها ما خدت الـviews ⇒ كل مسارات المركز بترمي no such table.
// ensure() بينشئهم بـIF NOT EXISTS على أي قاعدة عند الإقلاع. **النسخة دي مطابقة للي في schema.sql** —
// أي تغيير في تعريف العرض لازم يتعمل في الاتنين (الاختبار test/fxcenter-views.test.js بيقارن الاتنين).
const VIEW_DDL = [
`CREATE VIEW IF NOT EXISTS v_ledger_unified AS
WITH base AS (
  SELECT l.id AS id, l.code AS code, l.date AS date, l.type AS type, l.party AS party, l.net AS net, l.currency AS currency,
         l.void AS void, l.review AS review, l.is_test AS is_test,
         l.fx_rate AS fx_rate, l.fx_rate_date AS fx_rate_date,
         UPPER(TRIM(COALESCE(l.currency,''))) AS ccy
  FROM ledger l
),
rated AS (
  SELECT b.*,
    (SELECT fr.rate_to_egp FROM fx_rates fr WHERE fr.currency=b.ccy AND fr.rate_date<=COALESCE(b.date,'') AND fr.is_test=b.is_test ORDER BY fr.rate_date DESC LIMIT 1) AS r_rate,
    (SELECT MAX(fr.rate_date) FROM fx_rates fr WHERE fr.currency=b.ccy AND fr.rate_date<=COALESCE(b.date,'') AND fr.is_test=b.is_test) AS r_date
  FROM base b
)
SELECT id, code, date, type, party, net, currency, ccy AS currency_code,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN 1 ELSE COALESCE(fx_rate, r_rate) END AS rate_used,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN date ELSE COALESCE(fx_rate_date, r_date) END AS rate_date_used,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN 'جنيه' WHEN fx_rate IS NOT NULL THEN 'محفوظ' WHEN r_rate IS NOT NULL THEN 'مغطى' ELSE 'غير مغطى' END AS fx_status,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN net WHEN COALESCE(fx_rate, r_rate) IS NOT NULL THEN ROUND(net*COALESCE(fx_rate, r_rate),2) ELSE NULL END AS net_egp,
  void, review, is_test
FROM rated`,
`CREATE VIEW IF NOT EXISTS v_fin_by_currency AS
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
FROM x GROUP BY currency_code, is_test`,
];

function viewsExist() {
  try {
    const rows = D.db.prepare("SELECT name, sql FROM sqlite_master WHERE type='view' AND name IN ('v_ledger_unified','v_fin_by_currency')").all();
    if (rows.length !== 2) return false;
    const lu = rows.find((r) => r.name === 'v_ledger_unified');
    return !!(lu && /fx_rate/.test(String(lu.sql || '')));   // النسخة اللي بتقرا السعر المحفوظ
  } catch (e) { return false; }
}

function viewSql(name) { try { const r = D.db.prepare("SELECT sql FROM sqlite_master WHERE type='view' AND name=?").get(name); return r ? String(r.sql) : null; } catch (e) { return null; } }
function ensure() {
  // عملات متعددة (قرار محمد ٢٩ ديسمبر ٢٠٢٦): العرض القديم كان بيحسب سعر الصرف وقت القراءة بس.
  // النسخة الجديدة بتفضّل السعر المحفوظ على صف الدفتر. العرض مش بيانات — إعادة إنشائه آمنة،
  // بس لازم تتعمل مرة على أي قاعدة موجودة (وإلا تفضل النسخة القديمة للأبد).
  const oldSql = viewSql('v_ledger_unified');
  if (oldSql && !/fx_rate/.test(oldSql)) { try { D.db.exec('DROP VIEW IF EXISTS v_fin_by_currency'); D.db.exec('DROP VIEW IF EXISTS v_ledger_unified'); } catch (e) { console.error('fxcenter: view drop — ' + ((e && e.message) || e)); } }
  const out = { created: [], already: viewsExist(), failed: [] };
  if (out.already) return out;
  for (const ddl of VIEW_DDL) {
    try { D.db.exec(ddl); const nm = /CREATE VIEW IF NOT EXISTS (\w+)/.exec(ddl)[1]; out.created.push(nm); }
    catch (e) { out.failed.push(String((e && e.message) || e)); }
  }
  return out;
}

function q(req) {
  try { return new URL(req.url, 'http://x').searchParams; } catch (e) { return new URLSearchParams(); }
}
function iso(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null; }
function num(v, dflt) { if (v == null || v === '') return dflt; const n = Number(v); return Number.isFinite(n) ? n : dflt; }   // القيمة الغايبة تاخد الافتراضي (كانت بتتحول ٠ فـsize يبقى ١)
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
  if (p[0] !== 'fin' || (p[1] !== 'currency' && p[1] !== 'fx')) return false;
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

  // عملات متعددة (قرار محمد ٢٩ ديسمبر ٢٠٢٦): العملات من الإعدادات + السعر المحفوظ مع كل مستند
  if (p[1] === 'fx') {
    const FX = require('./fxsnap');
    const seg = p[2] || '';
    if (method === 'GET' && seg === 'rate') {
      const cur = String(sp.get('currency') || '').trim().toUpperCase();
      const d = iso(sp.get('date')) || FX.today();
      if (!cur) throw bad('العملة مطلوبة');
      const s = FX.snap(cur, d, isTest);
      return send(res, 200, { currency: s.currency, date: d, rate: s.rate, rate_date: s.rate_date, status: s.status, base: FX.isBase(cur), note: s.status === 'missing' ? 'مفيش سعر مسجل للعملة ' + cur + ' في تاريخ ' + d + ' أو قبله — سجّله من مركز العملات قبل ما المستند يتحفظ' : null }), true;
    }
    if (method === 'GET' && seg === 'currencies') {
      const L = (D.getSettings() || {}).lists || {};
      const list = Array.isArray(L.currencies) && L.currencies.length ? L.currencies.slice() : ['EGP'];
      const rows = list.map((c) => { const s = FX.snap(c, FX.today(), isTest); return { code: FX.norm(c), base: FX.isBase(c), rate_today: s.rate, rate_date: s.rate_date, status: s.status }; });
      return send(res, 200, { base: FX.BASE, count: rows.length, currencies: rows, missing_rate: rows.filter((r) => r.status === 'missing').map((r) => r.code) }), true;
    }
    if (method === 'GET' && seg === 'missing') {
      const rows = FX.missing({ is_test: isTest, limit: num(sp.get('limit'), 100) });
      const by = {};
      for (const r of rows) { by[r.currency] = (by[r.currency] || 0) + 1; }
      return send(res, 200, { count: rows.length, by_currency: by, rows, note: rows.length ? 'مستندات بعملة أجنبية من غير سعر صرف محفوظ — أرقام التقارير ناقصة لحد ما تتغطى' : null }), true;
    }
    if (method === 'POST' && seg === 'restamp') {
      const SC = require('./scope');
      if (!SC.top(u)) throw forbid('إعادة ختم سعر الصرف للإدارة بس');
      let body = {};
      try { body = await readBody(req); } catch (e) { body = {}; }
      const limit = Math.max(1, Math.min(500, num(body && body.limit, 200)));
      const rows = FX.missing({ is_test: isTest, limit });
      const done = [], still = [];
      for (const r of rows) {
        const out = FX.stamp(r.table, r.doc);
        const k = out && (out.fx || out.c_fx || out.s_fx);
        if (k && k.rate != null) done.push({ table: r.table, doc: r.doc, currency: k.currency, rate: k.rate, rate_date: k.rate_date }); else still.push(r);
      }
      try { D.audit(u.username, 'fx_restamp', 'fx_rates', 'restamp', { done: done.length, still: still.length, is_test: isTest }); } catch (e) {}
      return send(res, 200, { ok: true, stamped: done.length, still_missing: still.length, done, still }), true;
    }
    return false;
  }

  if (method !== 'GET') return false;
  return send(res, 200, build(req, isTest)), true;
}

module.exports = { route, build, ensure, viewsExist, VIEW_DDL };
