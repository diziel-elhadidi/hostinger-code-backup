/* taxclients-ui.js — UJ-TAX-CLIENTS: منطق شاشة «الضريبة لكل عميل» في مكان واحد قابل للاختبار.
   عقد السيرفر (taxclients.js في فرع price-money):
     GET /api/tax-clients?cur=&from=&to=&party=&format=csv
     { currency, currencies[], from, to, party, count,
       rows: [{ party, party_name, tax_no, national_id, documents, base, vat, net, wht_withheld,
                months: [{ period, documents, base, vat, net, wht_withheld }] }],
       totals: { base, vat, net, wht_withheld, documents } }
     الأدوار: accountant · admin · executive · fin_mgr · acc_mgr · reviewer — غيرهم 403.
     فوق ٥٠٠٠٠ صف: 413 نص عادي «ضيّق الفترة أو اختار طرف أو عملة».
   قواعد إلزامية: الإجماليات من totals بتاع السيرفر (مش مجموع في المتصفح)،
   والرقم الضريبي بيرجع للرقم القومي لو مفيش ضريبي. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzTaxClients = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  var READ = ['accountant', 'admin', 'executive', 'fin_mgr', 'acc_mgr', 'reviewer'];   // نفس READ في taxclients.js
  var MAX_ROWS = 50000;
  var NA = '—';

  function canRead(me) { return READ.indexOf(String((me && me.role) || '')) > -1; }

  function qs(ui) {
    ui = ui || {};
    return [['cur', ui.cur], ['from', ui.from], ['to', ui.to], ['party', ui.party]]
      .filter(function (p) { return p[1] != null && String(p[1]).trim() !== ''; })
      .map(function (p) { return p[0] + '=' + encodeURIComponent(String(p[1]).trim()); }).join('&');
  }
  function url(ui, csv) {
    var q = qs(ui);
    var parts = [];
    if (csv) parts.push('format=csv');
    if (q) parts.push(q);
    return '/api/tax-clients' + (parts.length ? '?' + parts.join('&') : '');
  }
  function apiPath(ui) { var q = qs(ui); return 'tax-clients' + (q ? '?' + q : ''); }

  // الرقم الضريبي، ولو مفيش بيرجع للرقم القومي، ولو مفيش الاتنين شرطة
  function taxIdOf(r) {
    r = r || {};
    var t = String(r.tax_no || '').trim(), n = String(r.national_id || '').trim();
    return t || n || NA;
  }
  function taxIdKind(r) {
    r = r || {};
    if (String(r.tax_no || '').trim()) return 'tax';
    if (String(r.national_id || '').trim()) return 'national';
    return 'none';
  }

  // الإجماليات: من السيرفر بس — لو ناقصة بتفضل صفر معناها «السيرفر مبعتش»، مش بنجمع بنفسنا
  function totalsOf(d) {
    var t = (d && d.totals) || {};
    var n = function (v) { return (v == null || v === '' || isNaN(+v)) ? 0 : +v; };
    return { base: n(t.base), vat: n(t.vat), net: n(t.net), wht_withheld: n(t.wht_withheld), documents: n(t.documents) };
  }

  function currenciesOf(d) {
    var cs = (d && Array.isArray(d.currencies)) ? d.currencies.slice() : [];
    if (d && d.currency && cs.indexOf(d.currency) < 0) cs.unshift(d.currency);
    return cs;
  }

  function monthsOf(r) {
    var ms = (r && Array.isArray(r.months)) ? r.months.slice() : [];
    return ms.sort(function (a, b) { return String(b.period || '').localeCompare(String(a.period || '')); });
  }

  function rowCount(d) {
    if (!d) return 0;
    if (typeof d.count === 'number') return d.count;
    return Array.isArray(d.rows) ? d.rows.length : 0;
  }

  // رسالة الفشل: 403 نص السيرفر · 413 النص المطلوب · غير كده نص السيرفر زي ما هو
  var TOO_BIG = 'ضيّق الفترة أو اختار طرف أو عملة';
  function errText(e) {
    if (!e) return '';
    if (e.status === 413) return TOO_BIG;   // النص المطلوب بالحرف — وسطر الحد بيتعرض لوحده
    // 404 هنا مش «مسار التطبيق غلط» — معناه إن السيرفر المنشور مافهوش موديول taxclients.js
    // (سيرفر.js:3856 بيرمي «مسار غير موجود» لما المفتاح مايلاقيش مسار). لازم جملة تفهم الموظف.
    if (e.status === 404) return 'شاشة التقرير مش متاحة على نسخة السيرفر دي — مسار التقرير (/api/tax-clients) مش موجود عليها. كلّم الدعم الفني.';
    var d = e.data || {};
    return String(d.error || e.message || '');
  }
  function isForbidden(e) { return !!e && (e.status === 403 || !!(e.data && e.data.forbidden)); }

  return { READ: READ, MAX_ROWS: MAX_ROWS, NA: NA, TOO_BIG: TOO_BIG, canRead: canRead, qs: qs, url: url, apiPath: apiPath,
    taxIdOf: taxIdOf, taxIdKind: taxIdKind, totalsOf: totalsOf, currenciesOf: currenciesOf, monthsOf: monthsOf, rowCount: rowCount,
    errText: errText, isForbidden: isForbidden };
});
