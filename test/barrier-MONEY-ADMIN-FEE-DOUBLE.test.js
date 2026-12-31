'use strict';
// ============================================================================
// test/barrier-MONEY-ADMIN-FEE-DOUBLE.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: الـ٣٪ إداري بتظهر مرتين في كشف التوزيع — سطر «الأساس» كان = السعر + الإداري،
//   وبعده سطر admin_fee بـ+1 ⇒ مجموع السطور الظاهرة للعميل = السعر + ٢×الإداري.
//   الفحص على مولّد سطور التوزيع الحقيقي (tripsplit.linesFor).
//   node test/barrier-MONEY-ADMIN-FEE-DOUBLE.test.js
// ============================================================================
const B = require('./_barrier').boot('admin-fee-double');
const T = require('./_barrier').harness('MONEY-ADMIN-FEE-DOUBLE');
const TS = require('../tripsplit');
const PL = require('../pricelayer');

B.D.setSetting('admin_fee_pct', '0.03');
B.D.setSetting('commission_pct', '0.07');

const P = 19250;
const out = TS.linesFor('OP-ADM-1', P);
const rows = out.lines;
const by = (k) => rows.find((r) => r.k === k);

T.ok(!!by('admin_fee'), 'فيه سطر إداري', rows.map(r => r.k));
const admin = by('admin_fee').amount;
T.ok(Math.abs(admin - Math.round(P * 0.03 * 100) / 100) < 0.02, 'الإداري = ٣٪ من سعر العميل (' + (P * 0.03).toFixed(2) + ')', admin);
T.ok(Math.abs(by('base').amount - P) < 0.01, 'سطر «الأساس» = سعر العميل من غير الإداري', by('base').amount);
T.ok(Math.abs(by('client_account').amount - (P + admin)) < 0.02, 'حساب العميل = السعر + الإداري مرة واحدة', by('client_account').amount);

const tot = by('client_account').amount;
T.ok(Math.abs((by('base').amount + admin) - tot) < 0.02, 'الأساس + الإداري = حساب العميل', { base: by('base').amount, admin, tot });
// لو الأساس فضل P+admin (العيب القديم) كان الأساس+الإداري هيبقى السعر + ٢×الإداري
T.ok(Math.abs((by('base').amount + admin) - (P + 2 * admin)) > 0.01, 'الأساس + الإداري مش السعر + ٢×الإداري', { base: by('base').amount, admin });
T.done();
