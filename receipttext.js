'use strict';
// receipttext.js — RECEIPT-LANG-RULES (بند الشيت): الإيصال يطبع بلغة العميل بس.
//   القاعدة:
//     • عميل عربي (lang='ar') ⇒ الإيصال عربي بس.
//     • عميل طلب إنجليزي (lang='en') ⇒ الإيصال بالاتنين (عربي + إنجليزي) جنب بعض.
//     • مفيش لغة على العميل ⇒ لغة الطلب (reqCtx.lang) وإلا عربي.
//     • الإيصال الملغى بيطبع بكلمة «ملغى» (عربي) / «Void» (إنجليزي) — المستند بيفضل في السجل.
//   حدود متعمدة: الوحدة دي بتنسّق نص بس — مفيش أي حساب أو تجميع أو تحويل عملة.

const LANGS = ['ar', 'en'];

const LABELS = {
  ar: {
    title: 'إيصال', deposit: 'إيصال ديبوزيت', payment: 'إيصال دفع',
    code: 'رقم الإيصال', party: 'العميل', amount: 'المبلغ', method: 'طريقة الدفع',
    date: 'التاريخ', status: 'الحالة', reason: 'سبب الإلغاء', trip: 'النقلة',
  },
  en: {
    title: 'Receipt', deposit: 'Deposit receipt', payment: 'Payment receipt',
    code: 'Receipt no.', party: 'Client', amount: 'Amount', method: 'Method',
    date: 'Date', status: 'Status', reason: 'Void reason', trip: 'Trip',
  },
};

const STATUS = {
  ar: { draft: 'مسودة', pending: 'معلّق', approved: 'معتمد', rejected: 'مرفوض', void: 'ملغى' },
  en: { draft: 'Draft', pending: 'Pending', approved: 'Approved', rejected: 'Rejected', void: 'Void' },
};

const VOID_WORDS = ['ملغى', 'ملغاة', 'ملغي', 'void', 'voided', 'cancelled', 'canceled'];

function normLang(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return null;
  if (s.indexOf('en') === 0) return 'en';
  if (s.indexOf('ar') === 0) return 'ar';
  return null;
}

// لغة العميل من صف العميل أو من نص، وإلا لغة الطلب
function clientLang(party, fallback) {
  let v = null;
  if (party && typeof party === 'object') v = party.lang || party.language || party.preferred_lang || party.party_lang;
  else v = party;
  return normLang(v) || normLang(fallback) || 'ar';
}

// ترتيب الطباعة: عربي بس، أو الاتنين لو العميل طلب إنجليزي
function order(lang) { return clientLang(lang) === 'en' ? ['ar', 'en'] : ['ar']; }

function isVoided(status) {
  return VOID_WORDS.indexOf(String(status == null ? '' : status).trim().toLowerCase()) > -1;
}

function statusWord(status, lang) {
  const L = normLang(lang) || 'ar';
  if (isVoided(status)) return STATUS[L].void;
  const k = String(status == null ? '' : status).trim().toLowerCase();
  return STATUS[L][k] || String(status == null ? '' : status);
}

// المبلغ بيتطبع زي ما جه — مفيش تقريب ولا جمع هنا
function amountText(amount, currency) {
  const a = (amount == null || amount === '') ? '' : String(amount);
  const c = String(currency == null ? '' : currency).trim();
  return (a + (c ? ' ' + c : '')).trim();
}

function line(label, value) {
  const v = (value == null) ? '' : String(value).trim();
  return v ? label + ': ' + v : '';
}

// render: بيرجّع سطور الطباعة بالترتيب الصح. kind = deposit | payment
function render(receipt, opts) {
  const r = receipt || {};
  const o = opts || {};
  const lang = clientLang(o.party || o.party_lang || r.party_lang || r.lang, o.fallback);
  const kind = o.kind === 'payment' ? 'payment' : 'deposit';
  const code = r.code || r.receipt_no || r.number || '';
  const party = o.party_name || r.party_name || r.client_name || r.party || r.client || '';
  const out = [];
  order(lang).forEach((L) => {
    const T = LABELS[L];
    out.push(T[kind] + (code ? ' — ' + code : ''));
    [line(T.party, party), line(T.trip, r.trip || r.operation || ''),
     line(T.amount, amountText(r.amount, r.currency || 'EGP')),
     line(T.method, r.method || ''), line(T.date, r.received_at || r.date || r.created_at || ''),
     line(T.status, statusWord(r.status, L)),
     line(T.reason, isVoided(r.status) ? (r.void_reason || r.reason || '') : '')]
      .filter(Boolean).forEach((s) => out.push(s));
  });
  return out;
}

module.exports = { LANGS, LABELS, STATUS, normLang, clientLang, order, isVoided, statusWord, amountText, render };
