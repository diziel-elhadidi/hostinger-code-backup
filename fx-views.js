'use strict';
// fx-views.js — تعريف الفيوهين اللي fxcenter.js بيقرا منهم (٢٢ ديسمبر ٢٠٢٦).
//
// المشكلة: التعريفين موجودين في schema.sql من ٢١ ديسمبر، لكن db.js بيبني ٧٢ جدول من ٤٠٩ في schema.sql،
// فالفيوهات مكانتش بتتنفذ في أي مسار بناء. النتيجة: fxcenter.js:21,47,57,58 بيرمي "no such table"
// على برود، وشاشة مركز العملات فاضية/بتفشل.
//
// المصدر: schema.sql — التعريفان منقولان حرفيًا. مفيش SQL مكتوب من دماغ حد،
// و test/fx-views.test.js بيتأكد إن النص هنا مطابق لنص schema.sql بالحرف.
const VIEWS = [
  `CREATE VIEW IF NOT EXISTS v_ledger_unified AS
WITH base AS (
  SELECT l.id AS id, l.code AS code, l.date AS date, l.type AS type, l.party AS party, l.net AS net, l.currency AS currency,
         l.void AS void, l.review AS review, l.is_test AS is_test,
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
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN 1 ELSE r_rate END AS rate_used,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN date ELSE r_date END AS rate_date_used,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN 'جنيه' WHEN r_rate IS NOT NULL THEN 'مغطى' ELSE 'غير مغطى' END AS fx_status,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN net WHEN r_rate IS NOT NULL THEN ROUND(net*r_rate,2) ELSE NULL END AS net_egp,
  void, review, is_test
FROM rated;`,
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
FROM x GROUP BY currency_code, is_test;`,
];

function ensure(db) {
  const done = [];
  for (const sql of VIEWS) {
    db.exec(sql);
    const name = (sql.match(/CREATE\s+VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z0-9_]*)/i) || [])[1];
    if (name) done.push(name);
  }
  return done;
}

module.exports = { VIEWS, ensure };
