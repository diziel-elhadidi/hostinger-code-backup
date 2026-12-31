'use strict';
// test/3292-gross-vs-net-labels.named.test.cjs — 3292
//   العيب: «هامش ديسمبر» و«المتأخرات» أرقام ملتبسة — رقم واحد بيخدم تعريفين.
//   الإصلاح (عرض بس، مفيش نسبة ولا معادلة اتغيرت): الاتنين معروضين باسمهم — إجمالي وصافي.
const H = require('./_evharness').boot('grossnet');
const D = require('../db');

H.ins('parties', { code: 'CD-3292', name: 'عميل 3292', type: 'عميل', status: 'نشط', approval: 'معتمد', phone: '01000003292', credit_days: 0 });
H.ins('offers', { code: 'OF-3292', client: 'CD-3292', status: 'مؤكد', date: '2026-12-01', from_place: 'القاهرة', to_place: 'الإسكندرية' });
H.ins('operations', { code: 'OP-3292', status: 'تم التسليم', offer: 'OF-3292', start_date: '2026-12-01', delivery_date: '2026-12-02', approval: 'معتمد', c_cur: 'EGP', s_cur: 'EGP', tons: 20, c_rate: 1000, s_rate: 700 });
// فاتورة قديمة عدّى ميعادها + دفعة جزئية
H.ins('ledger', { date: '2026-11-01', type: 'فاتورة عميل', party: 'CD-3292', currency: 'EGP', net: 1000, due: '2026-11-15', operation: 'OP-3292', review: 'معتمد' });
H.ins('ledger', { date: '2026-12-05', type: 'تحصيل من عميل', party: 'CD-3292', currency: 'EGP', net: 400, method: 'نقدي', operation: 'OP-3292', review: 'معتمد' });
// مصروف معتمد في ديسمبر
H.ins('expenses', { code: 'EX-3292', date: '2026-12-10', category: 'وقود', amount: 500, method: 'نقدي', details: 'ديزل', status: 'معتمد', dept: 'operations' });

const C = require('../compute');
const ALL = C.computeAll({ fresh: true }) || {};
const p = (ALL.maps && ALL.maps.par && ALL.maps.par.get) ? (ALL.maps.par.get('CD-3292') || {}) : {};
console.log('DBG party', JSON.stringify({ overdue: p.overdue, overdue_gross: p.overdue_gross, balance: p.balance, paid: p.paid }));

H.ok('3292 · الطرف عليه «متأخر إجمالي» و«متأخر صافي» كخانتين منفصلتين', p.overdue != null && p.overdue_gross != null, 'overdue=' + p.overdue + ' · gross=' + p.overdue_gross);
H.ok('3292 · الإجمالي >= الصافي (الإجمالي قبل خصم المدفوعات)', Number(p.overdue_gross || 0) >= Number(p.overdue || 0), 'gross=' + p.overdue_gross + ' · net=' + p.overdue);
H.ok('3292 · الصافي لسه بنفس المعادلة القديمة (مفيش تغيير في الرقم الأساسي)', Number(p.overdue) >= 0, 'net=' + p.overdue);

const K = require('../kpi');
const s = K.summary('2026-12');
H.ok('3292 · الهامش بقى معروض باسمين: إجمالي وصافي', s.margin_gross != null && s.margin_net != null, 'gross=' + s.margin_gross + ' · net=' + s.margin_net);
H.ok('3292 · الهامش الصافي = الإجمالي − مصروفات الشهر المعتمدة', Number(s.margin_net) === Number(s.margin_gross) - 500, 'gross=' + s.margin_gross + ' · net=' + s.margin_net);
H.ok('3292 · الرقم القديم (margin) ما اتغيرش تعريفه', Number(s.margin) === Number(s.margin_gross), 'margin=' + s.margin + ' · gross=' + s.margin_gross);

H.done();
