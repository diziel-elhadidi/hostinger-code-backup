'use strict';
// ============================================================================
// money-keys.config.js — المكان الوحيد لقايمة مفاتيح الفلوس.
//   عدّل هنا وبس. الحارس (money-keys.test.js) بيقرا من الملف ده.
// ============================================================================

// البيوت: الملفات اللي مسموح فيها قراءة مفتاح مالي مباشرة.
const homes = ['ratedefaults.js', 'meta.js', 'moneyrule.js', 'pricelayer.js', 'pct.js'];

// الملفات المفحوصة — مسار الفلوس بس (نفس نطاق حارس الأرقام).
const scan = [
  'moneyrule.js', 'pricelayer.js', 'invoices.js', 'bol.js', 'payments.js',
  'latepenalty.js', 'salescomm.js', 'partnerreturn.js', 'tripsplit.js',
  'creditterms.js', 'dwell.js', 'pricing.js', 'compute.js', 'clientprice.js',
  'installments.js', 'debtplans.js', 'paysched.js', 'easykash.js',
];

// أسماء بديلة لنفس القيمة — أي اتنين من نفس المجموعة مقروءين = نفس الرقم بمفتاحين.
const aliases = [
  ['admin_fee_pct', 'admin_on_top_pct', 'admin_pct'],
  ['diesel_pct', 'comm_pct', 'commission_pct', 'diesel_commission_pct'],
  ['agent_commission_pct', 'agent_pct'],
  ['insurance_reserve_pct', 'insurance_pct', 'insurance_rate'],
  ['truck_pct', 'owner_pct', 'truck_owner_pct'],
  ['client_markup_pct', 'markup_pct', 'client_pct'],
  ['sales_commission_pct', 'sales_pct'],
  ['referral_pct', 'referral_commission_pct'],
  ['vat_rate', 'vat_pct', 'tax_pct'],
];

// شكل المفتاح المالي — أي مفتاح بالشكل ده بيتعامل كمالي.
const financialKey = /^[a-z0-9_]*(_pct|_rate|_amount|_fee|_price|_prices|_commission)$/;

module.exports = { homes, scan, aliases, financialKey };
