/* creditnotes-ui.js — UJ-CN-01: منطق شاشة «إشعارات الدائن» في مكان واحد قابل للاختبار.
   العقد (فرع التسعير a3fff951): GET /api/credit-notes?party=&from=&to= · POST /api/credit-notes ·
   POST /api/credit-notes/<code>/void. الجداول: credit_notes.
   الشاشة بتبني على العقد وبتقرا الأسماء المحتملة للحقول (number/code/no · amount_before_tax/subtotal/...)
   عشان تشتغل من غير تعديل لما الراوت ينتشر. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzCreditNotes = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  // قراءة: الحسابات والإدارة والمبيعات والمراجعة · إنشاء وإلغاء: الحسابات والإدارة
  function canRead(me) {
    me = me || {};
    if (me.finance || me.money_boss || me.money || me.sales || me.review || me.acct_approve) return true;
    return ['admin', 'executive', 'accountant', 'sales', 'reviewer'].indexOf(String(me.role || '')) > -1;
  }
  function canWrite(me) {
    me = me || {};
    if (me.finance || me.money_boss) return true;
    return ['admin', 'executive', 'accountant'].indexOf(String(me.role || '')) > -1;
  }

  var VOID_WORDS = ['ملغاة', 'ملغى', 'ملغي', 'void', 'voided', 'cancelled', 'canceled'];
  function isVoided(row) {
    row = row || {};
    var s = String(row.status || row.state || '').trim().toLowerCase();
    return VOID_WORDS.indexOf(s) > -1;
  }

  function pick(row, keys) {
    row = row || {};
    for (var i = 0; i < keys.length; i++) if (row[keys[i]] != null && row[keys[i]] !== '') return row[keys[i]];
    return null;
  }
  function num(v) { return (v == null || v === '' || isNaN(+v)) ? 0 : +v; }

  function normalize(row) {
    row = row || {};
    return {
      code: String(pick(row, ['code', 'number', 'no', 'id']) || ''),
      date: pick(row, ['date', 'created_at', 'issued_at', 'day']) || '',
      party: String(pick(row, ['party', 'client', 'customer', 'party_name', 'client_name']) || ''),
      before_tax: num(pick(row, ['amount_before_tax', 'before_tax', 'subtotal', 'net', 'amount'])),
      tax: num(pick(row, ['tax', 'tax_amount', 'vat'])),
      total: num(pick(row, ['total', 'grand_total', 'gross'])),
      status: String(pick(row, ['status', 'state']) || ''),
      reason: String(pick(row, ['reason', 'note', 'why']) || ''),
      voided: isVoided(row)
    };
  }

  // الإجماليات بتستثني الملغى
  function totals(rows) {
    var out = { before_tax: 0, tax: 0, total: 0, count: 0, voided: 0 };
    (rows || []).forEach(function (r) {
      var n = normalize(r);
      if (n.voided) { out.voided++; return; }
      out.before_tax += n.before_tax; out.tax += n.tax; out.total += (n.total || (n.before_tax + n.tax)); out.count++;
    });
    out.before_tax = Math.round(out.before_tax * 100) / 100;
    out.tax = Math.round(out.tax * 100) / 100;
    out.total = Math.round(out.total * 100) / 100;
    return out;
  }

  function queryString(f) {
    f = f || {};
    return [['party', f.party], ['from', f.from], ['to', f.to]]
      .filter(function (x) { return x[1] != null && String(x[1]).trim() !== ''; })
      .map(function (x) { return x[0] + '=' + encodeURIComponent(String(x[1]).trim()); }).join('&');
  }

  // جسم الإنشاء: عميل · تاريخ · مبلغ قبل الضريبة · نسبة الضريبة · سبب · فاتورة أصلية (اختياري)
  function createBody(f) {
    f = f || {};
    var body = {
      party: String(f.party || '').trim(),
      date: String(f.date || '').trim(),
      amount_before_tax: num(f.amount_before_tax),
      tax_rate: num(f.tax_rate),
      reason: String(f.reason || '').trim()
    };
    var inv = String(f.invoice || '').trim();
    if (inv) body.invoice = inv;
    return body;
  }
  function createErrors(f) {
    var b = createBody(f), errs = [];
    if (!b.party) errs.push('العميل مطلوب');
    if (!b.date) errs.push('التاريخ مطلوب');
    if (!(b.amount_before_tax > 0)) errs.push('المبلغ قبل الضريبة يجب أن أكبر من صفر');
    if (b.tax_rate < 0 || b.tax_rate > 100) errs.push('نسبة الضريبة بين ٠ و١٠٠');
    if (!b.reason) errs.push('السبب مطلوب');
    return errs;
  }
  function voidBody(reason) { return { reason: String(reason == null ? '' : reason).trim() }; }
  function voidReasonOk(v) { return String(v == null ? '' : v).trim().length >= 3; }

  return { canRead: canRead, canWrite: canWrite, isVoided: isVoided, normalize: normalize, totals: totals,
    queryString: queryString, createBody: createBody, createErrors: createErrors, voidBody: voidBody, voidReasonOk: voidReasonOk };
});
