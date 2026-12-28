'use strict';
// UJ-MONEY-01 — رصيد العميل الدائن من مصدر واحد.
// المتوقع: اللي بيتضاف على client_credits هو نفسه اللي بيظهر في parties.balance — مفيش رقمين متعارضين.
const { D, ok, done } = require('./_g3bdb');
const IV = require('../invoices');
IV.ensureClientCredits();
const p = 'CD-G3BM1';
D.db.prepare("INSERT INTO parties(code,name,type,phone,approval,status,created_at) VALUES(?,?,?,?,?,?,?)").run(p, 'عميل مصدرين', 'عميل مباشر', '01000000531', 'معتمد', 'نشط', D.now());
IV.addCredit({ party: p, cur: 'جنيه', amount: 300, source: 'اختبار', ref: 'G3B-M1' });
const fromCredits = IV.creditOf(p, 'جنيه');
ok(fromCredits === 300, 'client_credits: الرصيد ٣٠٠', fromCredits);
// البند بيقول إن فيه مصدر تاني parties.balance — العمود ده مش موجود في السكيما الحالية.
const cols = D.db.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
ok(!cols.includes('balance'), 'مفيش عمود parties.balance (المصدر التاني اللي في البند مش موجود)', cols.filter((c) => /bal|credit/.test(c)));
ok(cols.includes('credit_limit'), 'اللي على parties هو credit_limit (سقف) مش رصيد');
ok(fromCredits === 300 && !cols.includes('balance'), 'مصدر واحد للرصيد الدائن: client_credits', { fromCredits });
done('uj-money-01');
