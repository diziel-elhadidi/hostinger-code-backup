'use strict';
// ============================================================================
// test/barrier-UJ-MONEY-02.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «تعريف جدول client_credits مكرر بمخططين مختلفين في invoices.js:92 و credits.js:5».
//   الفحص:
//     (١) تعريف واحد بس للجدول في الكود كله — ومكانه invoices.js
//     (٢) المسارين (credits.add و invoices.addCredit) بيكتبوا نفس شكل الصف
//     (٣) الرصيد بيتقرا من الاتنين بنفس الرقم (invoices.creditOf + clientwallet.balance)
//     (٤) التكرار بنفس الـref مابيزوّدش صف في أي مسار
//   node test/barrier-UJ-MONEY-02.test.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const B = require('./_barrier').boot('uj-money-02');
const T = require('./_barrier').harness('UJ-MONEY-02');
const INV = require('../invoices');
const CW = require('../clientwallet');
const CR = require('../credits')(B.D);

// (١) تعريف واحد للجدول
const hits = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'test', 'public', 'data', '.git', 'docs', 'ops'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!e.name.endsWith('.js')) continue;
    const s = fs.readFileSync(p, 'utf8');
    if (/CREATE TABLE IF NOT EXISTS client_credits/i.test(s)) hits.push(path.relative(process.cwd(), p));
  }
})(process.cwd());
T.ok(hits.length === 1, '١ · تعريف جدول client_credits مرة واحدة بس في الكود', hits);
T.ok(hits[0] === 'invoices.js', '١ · والتعريف مكانه invoices.js (مصدر واحد)', hits[0]);

// (٤ب) الأعمدة القديمة لسه موجودة عشان الكتابة القديمة ماتقعش
const cols = B.D.db.prepare('PRAGMA table_info(client_credits)').all().map((c) => c.name);
T.ok(cols.includes('created_at') && cols.includes('cur') && cols.includes('ref'), '١ · الأعمدة القديمة موجودة (الكتابة القديمة ماتقعش)', cols.join(','));

B.ins('parties', { code: 'CD-M2A', name: 'عميل أ', type: 'عميل مباشر', status: 'نشط' });
B.ins('parties', { code: 'CD-M2B', name: 'عميل ب', type: 'عميل مباشر', status: 'نشط' });

// (٢) مسار credits.add
CR.add({ party: 'CD-M2A', amount: 1200, ref: 'M2-A-1' });
T.ok(B.D.db.prepare("SELECT count(*) c FROM client_credits WHERE party_code='CD-M2A'").get().c === 1, '٢ · credits.add كتب صف واحد', B.D.db.prepare("SELECT count(*) c FROM client_credits WHERE party_code='CD-M2A'").get().c);
const rowA = B.D.db.prepare("SELECT * FROM client_credits WHERE party_code='CD-M2A'").get() || {};
T.ok(rowA.currency === 'جنيه' && Number(rowA.remaining) === 1200, '٢ · الصف الجاي من credits.add فيه currency+remaining', { currency: rowA.currency, remaining: rowA.remaining });
T.ok(!!rowA.at && !!rowA.created_at, '٢ · وفيه at وcreated_at', { at: rowA.at, created_at: rowA.created_at });

// (٣) نفس الرقم من المحركين
T.ok(Math.abs(INV.creditOf('CD-M2A', 'جنيه') - 1200) < 0.01, '٣ · invoices.creditOf بيقرا ١٢٠٠', INV.creditOf('CD-M2A', 'جنيه'));
T.ok(Math.abs(CW.balance('CD-M2A').available - 1200) < 0.01, '٣ · والمحفظة نفس الرقم', CW.balance('CD-M2A').available);

// (٤) نفس الـref تاني ⇒ مفيش صف زيادة
CR.add({ party: 'CD-M2A', amount: 1200, ref: 'M2-A-1' });
const nA = B.D.db.prepare("SELECT count(*) c FROM client_credits WHERE party_code='CD-M2A'").get().c;
T.ok(nA === 1, '٤ · credits.add مكرر بنفس ref مابيزوّدش صف', nA);

// (٢ب) المسار التاني invoices.addCredit
INV.addCredit({ party: 'CD-M2B', cur: 'جنيه', amount: 800, source: 'اختبار', ref: 'M2-B-1' });
const rowB = B.D.db.prepare("SELECT * FROM client_credits WHERE party_code='CD-M2B'").get() || {};
T.ok(rowB.currency === 'جنيه' && Number(rowB.remaining) === 800, '٢ · الصف الجاي من invoices.addCredit بنفس الشكل', { currency: rowB.currency, remaining: rowB.remaining });
T.ok(Math.abs(CW.balance('CD-M2B').available - 800) < 0.01, '٣ · المحفظة شايفة ٨٠٠ من المسار التاني', CW.balance('CD-M2B').available);

// (٥) فوق الـ٥٠٠٠ ⇒ «رد مطلوب» والرصيد المتاح صفر — نفس القاعدة من المسارين
CR.add({ party: 'CD-M2A', amount: 6000, ref: 'M2-A-BIG' });
const big = B.D.db.prepare("SELECT refund_state, remaining FROM client_credits WHERE ref='M2-A-BIG'").get() || {};
T.ok(big.refund_state === 'رد مطلوب' && Number(big.remaining) === 0, '٥ · ٦٠٠٠ من credits.add ⇒ «رد مطلوب» ورصيد صفر', big);
INV.addCredit({ party: 'CD-M2B', cur: 'جنيه', amount: 6000, source: 'اختبار', ref: 'M2-B-BIG' });
const bigB = B.D.db.prepare("SELECT refund_state, remaining FROM client_credits WHERE ref='M2-B-BIG'").get() || {};
T.ok(bigB.refund_state === 'رد مطلوب' && Number(bigB.remaining) === 0, '٥ · ونفس القاعدة من invoices.addCredit', bigB);
T.ok(Math.abs(CW.balance('CD-M2A').available - 1200) < 0.01, '٥ · والرصيد المتاح مازال ١٢٠٠ (الـ٦٠٠٠ مش رصيد)', CW.balance('CD-M2A').available);

T.done();
