'use strict';
// ============================================================================
// printed-money.config.js — نطاق حارس النصوص المطبوعة.
//   الملفات اللي بتطلّع نص للعميل (بوليصة · فاتورة · عرض · عقد).
// ============================================================================
const scan = [
  // مسار الفلوس
  'moneyrule.js', 'pricelayer.js', 'invoices.js', 'bol.js', 'payments.js',
  'latepenalty.js', 'salescomm.js', 'partnerreturn.js', 'tripsplit.js',
  'creditterms.js', 'dwell.js', 'pricing.js', 'compute.js', 'clientprice.js',
  'installments.js', 'debtplans.js', 'paysched.js', 'easykash.js',
  // مستندات بتطبع للعميل
  'docsen.js', 'creditnotes.js', 'bolterms.js', 'docgen.js', 'offers.js',
];

// علامات إن النص فيه فلوس أو نسبة
const moneyMark = /(%|٪|جنيه|ج\.م|EGP|ريال)/;
const digit = /[0-9٠-٩]/;

module.exports = { scan, moneyMark, digit };
