'use strict';
// UJ-MONEY-05 — قاعدة الـ٥٠٠٠ موحّدة على مساري الرصيد الدائن (invoices.addCredit و credits.add).
// تحت الحد = «رصيد» يتخصم آليًا · ٥٠٠٠ وأكتر = «رد مطلوب» ورصيده المتاح صفر.
const { D, ok, done } = require('./_g3bdb');
const IV = require('../invoices');
IV.ensureClientCredits();
const cod = (v) => (typeof v === 'string' ? v : (v && v.code));
const mk = (phone) => cod(D.insert('parties', { name: 'عميل ' + phone, type: 'عميل مباشر', phone, approval: 'معتمد' }, 'test'));
ok(IV.CREDIT_REFUND_MIN === 5000, 'الحد ٥٠٠٠ في invoices.js', IV.CREDIT_REFUND_MIN);
const a = mk('01000000511'), b = mk('01000000512');
const r1 = IV.addCredit({ party: a, cur: 'جنيه', amount: 4999, source: 'اختبار', ref: 'G3B-A' });
ok(r1 && r1.state === 'رصيد', 'invoices: ٤٩٩٩ → رصيد', r1);
const r2 = IV.addCredit({ party: b, cur: 'جنيه', amount: 5000, source: 'اختبار', ref: 'G3B-B' });
ok(r2 && r2.state === 'رد مطلوب', 'invoices: ٥٠٠٠ → رد مطلوب', r2);
ok(IV.creditOf(b, 'جنيه') === 0, 'invoices: «رد مطلوب» مش رصيد متاح', IV.creditOf(b, 'جنيه'));
const C = require('../credits')(D);
const c = mk('01000000513'), d = mk('01000000514');
C.add({ party: c, amount: 4999, bolId: 1, bolNo: 'B1', ref: 'G3B-C' });
C.add({ party: d, amount: 5000, bolId: 2, bolNo: 'B2', ref: 'G3B-D' });
const st = (p) => D.db.prepare('SELECT refund_state, remaining FROM client_credits WHERE party_code=?').get(p);
ok(st(c).refund_state === 'رصيد' && st(c).remaining === 4999, 'credits: ٤٩٩٩ → رصيد متاح', st(c));
ok(st(d).refund_state === 'رد مطلوب' && st(d).remaining === 0, 'credits: ٥٠٠٠ → رد مطلوب ورصيده صفر', st(d));
done('uj-money-05');
