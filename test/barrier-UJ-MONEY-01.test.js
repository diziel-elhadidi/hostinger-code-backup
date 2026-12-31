'use strict';
// ============================================================================
// test/barrier-UJ-MONEY-01.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «رصيد العميل الدائن بيتحسب من مصدرين مختلفين — client_credits و parties.balance —
//   ومش متزامنين». الفحص: محرك الفواتير والمحفظة بيقروا من client_credits بس،
//   وparties.balance مابيغيّرش الرصيد المتاح.
//   node test/barrier-UJ-MONEY-01.test.js
// ============================================================================
const B = require('./_barrier').boot('uj-money-01');
const T = require('./_barrier').harness('UJ-MONEY-01');
const INV = require('../invoices');
const CW = require('../clientwallet');

B.ins('parties', { code: 'CD-M1', name: 'عميل رصيد', type: 'عميل مباشر', status: 'نشط', balance: 5000 });

T.ok(INV.creditOf('CD-M1', 'جنيه') === 0, 'parties.balance = ٥٠٠٠ ومفيش قيود ⇒ الرصيد الدائن صفر (مش ٥٠٠٠)', INV.creditOf('CD-M1', 'جنيه'));
T.ok(CW.balance('CD-M1').available === 0, 'والمحفظة كمان صفر', CW.balance('CD-M1').available);

INV.addCredit({ party: 'CD-M1', cur: 'جنيه', amount: 3000, source: 'اختبار', ref: 'T-1' });
T.ok(Math.abs(INV.creditOf('CD-M1', 'جنيه') - 3000) < 0.01, 'بعد إضافة رصيد ٣٠٠٠ ⇒ الرصيد ٣٠٠٠ من client_credits', INV.creditOf('CD-M1', 'جنيه'));
T.ok(Math.abs(CW.balance('CD-M1').available - 3000) < 0.01, 'والمحفظة بتقرا نفس الرقم (مصدر واحد)', CW.balance('CD-M1').available);

// مفيش عمود parties.balance مخزّن أصلًا (الرصيد المحسوب في compute)، فمصدر الرصيد الدائن
// هو client_credits وحده — والفحص فوق بيثبت إن الفواتير والمحفظة بيقروا نفس الرقم.
const cols = B.D.db.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
T.ok(!cols.includes('balance'), 'مفيش عمود رصيد مخزّن على parties (مصدر تاني للرصيد)', cols.filter((c) => /bal|credit/.test(c)));
T.done();
