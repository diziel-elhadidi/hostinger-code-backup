'use strict';
// UJ-MONEY-03 — invoices.creditOf ما تبلعش الخطأ وترجع صفر.
// صفر معناه «العميل مالوش فلوس عندنا» — خطر ائتمان. أي خطأ قاعدة بيانات لازم يطلع.
const { D, ok, done } = require('./_g3bdb');
const IV = require('../invoices');
IV.ensureClientCredits();
const cod = (v) => (typeof v === 'string' ? v : (v && v.code));
const pcode = cod(D.insert('parties', { name: 'عميل رصيد', type: 'عميل مباشر', phone: '01000000501', approval: 'معتمد' }, 'test'));
ok(IV.creditOf(pcode, 'جنيه') === 0, 'عميل من غير صفوف → صفر (مش خطأ)');
IV.addCredit({ party: pcode, cur: 'جنيه', amount: 300, source: 'اختبار', ref: 'G3B-1' });
ok(IV.creditOf(pcode, 'جنيه') === 300, 'رصيد ٣٠٠ بيظهر', IV.creditOf(pcode, 'جنيه'));
// نكسر الجدول: أي خطأ لازم يطلع، مش يرجع صفر
D.db.exec('ALTER TABLE client_credits RENAME TO client_credits_bak');
let threw = false, got = null;
try { got = IV.creditOf(pcode, 'جنيه'); } catch (e) { threw = true; }
ok(threw, 'خطأ قاعدة البيانات بيطلع من creditOf (مش صفر)', got);
D.db.exec('ALTER TABLE client_credits_bak RENAME TO client_credits');
done('uj-money-03');
