'use strict';
// test/no-hardcoded-rates-wiring.test.js — النسب اللي كانت مكتوبة بقت بتقرا من الإعدادات (٣١ ديسمبر ٢٠٢٦)
//   credit_warn_pct · profit_pct · list_markup_pct · det_review_pct + admin (مصدر واحد rates.js).
//   node test/no-hardcoded-rates-wiring.test.js
const path = require('node:path');
const H = require('./_evharness').boot('rateswiring');
const D = H.D;
const R = require(path.join(__dirname, '..', 'rates'));
const PL = require(path.join(__dirname, '..', 'pricelayer'));
const IV = require(path.join(__dirname, '..', 'invoices'));

// الافتراضيات في المصدر الوحيد
H.ok(Math.abs(R.value('credit_warn_pct') - 0.70) < 1e-9, 'افتراضي تحذير الائتمان ٠٫٧٠ من rates', R.value('credit_warn_pct'));
H.ok(Math.abs(R.value('profit_pct') - 0.07) < 1e-9, 'افتراضي الربح ٠٫٠٧ من rates', R.value('profit_pct'));
H.ok(Math.abs(R.value('list_markup_pct') - 0.10) < 1e-9, 'افتراضي هامش القايمة ٠٫١٠ من rates', R.value('list_markup_pct'));
H.ok(Math.abs(R.value('det_review_pct') - 0.10) < 1e-9, 'افتراضي مراجعة العطلة ٠٫١٠ من rates', R.value('det_review_pct'));
H.ok(Math.abs(R.value('admin_fee_pct') - 0.03) < 1e-9, 'افتراضي الإداري ٠٫٠٣ من rates', R.value('admin_fee_pct'));

// الإعداد بيتقدّم على الافتراضي — يعني مفيش رقم مقفول في الكود
D.setSetting('credit_warn_pct', '0.55');
D.setSetting('profit_pct', '0.11');
D.setSetting('list_markup_pct', '0.12');
D.setSetting('det_review_pct', '0.2');
D.setSetting('admin_fee_pct', '0.04');
H.ok(Math.abs(R.value('credit_warn_pct') - 0.55) < 1e-9, 'credit_warn_pct بيتبع الإعداد', R.value('credit_warn_pct'));
H.ok(Math.abs(IV.CREDIT_WARN() - 0.55) < 1e-9, 'invoices.CREDIT_WARN بقى بيقرا من الإعداد', IV.CREDIT_WARN());
// sales_layer فاضي ⇒ الفرع الاحتياطي بيقرا من rates (لو الإعداد متغيّر يبقى مفيش رقم مقفول)
try { D.setSetting('pricing', JSON.stringify({ sales_layer: {} })); } catch (e) { }
const L = PL.layer();
H.ok(Math.abs(L.profit_pct - 0.11) < 1e-9, 'pricelayer.layer().profit_pct بيتبع الإعداد', L.profit_pct);
H.ok(Math.abs(L.admin_pct - 0.04) < 1e-9, 'pricelayer.layer().admin_pct بيتبع الإعداد (مش ٠٫٠٣ مكتوب)', L.admin_pct);
H.ok(Math.abs(L.list_markup - 0.12) < 1e-9, 'pricelayer.layer().list_markup بيتبع الإعداد', L.list_markup);
H.ok(Math.abs(PL.DEFAULT_ADMIN_PCT() - 0.04) < 1e-9, 'DEFAULT_ADMIN_PCT بقى دالة بتقرا من rates', PL.DEFAULT_ADMIN_PCT());
H.ok(Math.abs(R.value('det_review_pct') - 0.2) < 1e-9, 'det_review_pct بيتبع الإعداد', R.value('det_review_pct'));
H.done();
