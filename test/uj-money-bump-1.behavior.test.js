'use strict';
// ============================================================================
// test/uj-money-bump-1.behavior.test.js — UJ-MONEY-BUMP-1
//   العيب: الكتابة الخام (SQL) على جدول داخل في computeAll (custody/expenses) مابتزوّدش
//   إصدار الكاش ⇒ الشاشة بتفضل تقرا القيمة القديمة (مفيش مفوَّض / مين يتحمل قديم) بعد الحفظ.
//   الإصلاح `9b786b0d`: bump بعد كل كتابة خام.
// ============================================================================
const H = require('./_evharness').boot('moneybump');
const D = H.D;
const K = require('../compute');
const CF = require('../custodyflow');

H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('offers', { code: 'OF-1', client: 'C1', date: '2026-12-01', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'أثاث', tons: 10, truck_type: 'تريلا ستارة', status: 'تم الاتفاق', state: 'تم الاتفاق', price: 15000, approval: 'معتمد' });
H.ins('operations', { code: 'OP-1', offer: 'OF-1', client: 'C1', date: '2026-12-02', status: 'تم التحميل', c_rate: 15000, tons: 10, price: 15000, calc: 'بالوزن (طن)' });
H.ins('custody', { code: 'CU-1', date: '2026-12-02', operation: 'OP-1', side: 'المورد فقط', amount: 500, state: 'سارية' });

const before = K.computeAll();   // كاش متملي قبل الكتابة
const cBefore = (before.R.custody || []).find((r) => r.code === 'CU-1') || {};
H.ok(!!cBefore, 'UJ-MONEY-BUMP: صف العهدة داخل الموديل', !!cBefore);

let res = null, err = null;
try { res = CF.recordDelegation('OP-1', { name: 'أحمد المفوَّض', role: 'سواق', by_user: 'ops' }); } catch (e) { err = e; }
H.ok(!!(err === null && res && res.name === 'أحمد المفوَّض'), 'UJ-MONEY-BUMP: التفويض اتسجل', err ? String(err.message).slice(0, 100) : res);

const after = K.computeAll();
const cAfter = (after.R.custody || []).find((r) => r.code === 'CU-1') || {};
H.ok(String(cAfter.delegate_name || '') === 'أحمد المفوَّض', 'UJ-MONEY-BUMP: الشاشة بتقرا المفوَّض الجديد بعد الحفظ (مش كاش قديم)', cAfter.delegate_name);

H.done('UJ-MONEY-BUMP-1');
