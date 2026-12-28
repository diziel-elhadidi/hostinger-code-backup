'use strict';
// DEBT-WARNING-AFTER-LAUNCH — تحذير مديونية لعميل الآجل لما يقرب/يعدّي حده.
const { D, ok, done } = require('./_g3bdb');
const IV = require('../invoices');
IV.ensureClientCredits();
const p = 'CD-G3BDEBT';
D.db.prepare("INSERT INTO parties(code,name,type,phone,approval,status,credit_limit,created_at) VALUES(?,?,?,?,?,?,?,?)").run(p, 'عميل آجل', 'شركة نقل', '01000000521', 'معتمد', 'نشط', 10000, D.now());

const w1 = IV.creditCheck(p, 5000);
ok(w1.has_limit && w1.limit === 10000, 'السقف مقروء من parties.credit_limit', w1);
ok(w1.block === false && w1.warn === false, 'داخل الحد: مفيش تحذير ولا منع', w1);
const w2 = IV.creditCheck(p, 8000);
ok(w2.warn === true && w2.block === false, '٨٠٪ من الحد: تحذير من غير منع', w2);
const w3 = IV.creditCheck(p, 12000);
ok(w3.block === true, 'فوق الحد: منع', w3);
done('debt-warning');
