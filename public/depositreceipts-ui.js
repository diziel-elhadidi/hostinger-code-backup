/* depositreceipts-ui.js — UJ-DEPR-01: منطق شاشة «إيصالات الديبوزيت».
   العقد (فرع التسعير 182fe3b7): GET /api/deposit-receipts · POST /api/deposit-receipts ·
   POST /api/deposit-receipts/<code>/void.
   الإيصال مستند مش حركة فلوس: الشاشة دي مابتنادي ولا بتكتب على الدفتر — بتقرا حركات
   التحصيل المعتمدة بس عشان تختار منها عند الإصدار. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzDepositReceipts = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var VOID_WORDS = ['ملغاة', 'ملغى', 'ملغي', 'void', 'voided', 'cancelled', 'canceled'];
  function num(v) { return (v == null || v === '' || isNaN(+v)) ? 0 : +v; }
  function pick(o, keys) { o = o || {}; for (var i = 0; i < keys.length; i++) if (o[keys[i]] != null && o[keys[i]] !== '') return o[keys[i]]; return null; }
  function isVoided(row) { row = row || {}; return VOID_WORDS.indexOf(String(row.status || row.state || '').trim().toLowerCase()) > -1; }

  // إصدار/إلغاء: الحسابات والإدارة
  function canWrite(me) {
    me = me || {};
    if (me.finance || me.money_boss || me.acct_approve) return true;
    return ['admin', 'executive', 'accountant'].indexOf(String(me.role || '')) > -1;
  }
  function canRead(me) {
    if (canWrite(me)) return true;
    me = me || {};
    if (me.sales || me.review || me.manager) return true;
    return ['sales', 'reviewer', 'manager', 'operations'].indexOf(String(me.role || '')) > -1;
  }

  function normalize(row) {
    row = row || {};
    return {
      code: String(pick(row, ['code', 'number', 'no', 'id']) || ''),
      party: String(pick(row, ['party', 'client', 'client_name', 'party_name']) || ''),
      trip: String(pick(row, ['operation', 'trip', 'trip_code', 'offer']) || ''),
      collection: String(pick(row, ['collection', 'ledger_id', 'ledger', 'movement', 'collection_code']) || ''),
      amount: num(pick(row, ['amount', 'value', 'net'])),
      currency: String(pick(row, ['currency', 'cur']) || 'EGP'),
      method: String(pick(row, ['method', 'payment_method', 'way']) || ''),
      received_at: String(pick(row, ['received_at', 'date', 'paid_at', 'created_at']) || ''),
      status: String(pick(row, ['status', 'state']) || ''),
      issued_by: String(pick(row, ['issued_by', 'by_user', 'created_by', 'user']) || ''),
      void_reason: String(pick(row, ['void_reason', 'cancel_reason', 'void_why']) || ''),
      linked: !!(pick(row, ['collection', 'ledger_id', 'ledger', 'movement'])),
      voided: isVoided(row)
    };
  }

  // إجمالي الساري بس (الملغى مش داخل) — مقسّم بالعملة
  function totals(rows) {
    var by = {}, count = 0, voided = 0;
    (rows || []).forEach(function (r) {
      var n = normalize(r);
      if (n.voided) { voided++; return; }
      by[n.currency] = Math.round(((by[n.currency] || 0) + n.amount) * 100) / 100;
      count++;
    });
    return { by_currency: by, count: count, voided: voided };
  }

  // الحركات القابلة للإصدار: تحصيل معتمد، مش ملغى، وملهوش إيصال
  function pickable(ledgerRows) {
    return (ledgerRows || []).filter(function (r) {
      if (!r) return false;
      if (String(r.type || '') !== 'تحصيل من عميل') return false;
      if (String(r.review || '') !== 'معتمد') return false;
      if (String(r.void || '') === 'نعم') return false;
      if (pick(r, ['deposit_receipt', 'receipt_code', 'receipt'])) return false;
      return true;
    }).map(function (r) {
      return {
        id: String(pick(r, ['id', 'code', 'doc']) || ''),
        party: String(pick(r, ['party', 'client']) || ''),
        operation: String(r.operation || ''),
        net: num(pick(r, ['net', 'amount'])),
        currency: String(pick(r, ['currency', 'cur']) || 'EGP'),
        date: String(pick(r, ['date', 'paid_at', 'created_at']) || '')
      };
    });
  }

  function amountError(amount, net) {
    var a = num(amount), n = num(net);
    if (!(a > 0)) return 'يجب أن يكون المبلغ أكبر من صفر';
    if (a > n + 0.009) return 'المبلغ أكبر من صافي التحصيل';
    return null;
  }

  function issueBody(f) {
    f = f || {};
    var b = { collection: String(f.collection || '').trim(), amount: num(f.amount) };
    var note = String(f.note || '').trim(); if (note) b.note = note;
    var ref = String(f.ref || '').trim(); if (ref) b.ref = ref;
    return b;
  }

  function voidBody(reason) { return { reason: String(reason == null ? '' : reason).trim() }; }
  function voidReasonOk(v) { return String(v == null ? '' : v).trim().length >= 3; }

  // رسائل الحالات زي العقد
  function errText(e) {
    if (!e) return '';
    var d = e.data || {};
    if (d.code === 'DEPOSIT_RECEIPT_EXISTS') return 'الحركة دي عليها إيصال بالفعل';
    if (d.code === 'AMOUNT_OVER_NET') return 'المبلغ أكبر من صافي التحصيل';
    if (d.error) return String(d.error);
    if (e.status === 403 || d.status === 403) return 'مش عندك صلاحية';
    if (e.status === 404 || d.status === 404) return 'الإيصال مش موجود';
    return String(e.message || '');
  }

  // RECEIPT-LANG-RULES: الإيصال بيطبع بلغة العميل بس — عربي للعميل العربي، والاتنين لو طلب إنجليزي.
  // نص وشكل بس: مفيش أي حساب أو تجميع مبالغ هنا — المبلغ بيتطبع زي ما جه.
  var RECEIPT_LANG = {
    ar: { deposit: 'إيصال ديبوزيت', party: 'العميل', amount: 'المبلغ', method: 'طريقة الدفع', date: 'التاريخ', status: 'الحالة', reason: 'سبب الإلغاء', void: 'ملغى' },
    en: { deposit: 'Deposit receipt', party: 'Client', amount: 'Amount', method: 'Method', date: 'Date', status: 'Status', reason: 'Void reason', void: 'Void' }
  };
  function normLang(v) { var s = String(v == null ? '' : v).trim().toLowerCase(); if (!s) return null; if (s.indexOf('en') === 0) return 'en'; if (s.indexOf('ar') === 0) return 'ar'; return null; }
  function langOrder(lang) { return normLang(lang) === 'en' ? ['ar', 'en'] : ['ar']; }
  function receiptLines(row, lang) {
    var n = normalize(row || {}), out = [];
    langOrder(lang).forEach(function (L) {
      var T = RECEIPT_LANG[L];
      out.push(T.deposit + (n.code ? ' — ' + n.code : ''));
      if (n.party) out.push(T.party + ': ' + n.party);
      if (n.amount !== '' && n.amount != null) out.push(T.amount + ': ' + String(n.amount) + (n.currency ? ' ' + n.currency : ''));
      if (n.method) out.push(T.method + ': ' + n.method);
      if (n.received_at) out.push(T.date + ': ' + n.received_at);
      out.push(T.status + ': ' + (n.voided ? T.void : (n.status || '')));
      if (n.voided && n.void_reason) out.push(T.reason + ': ' + n.void_reason);
    });
    return out;
  }

  return { canRead: canRead, canWrite: canWrite, isVoided: isVoided, normalize: normalize, totals: totals,
    pickable: pickable, amountError: amountError, receiptLines: receiptLines, langOrder: langOrder, issueBody: issueBody, voidBody: voidBody, voidReasonOk: voidReasonOk, errText: errText };
});
