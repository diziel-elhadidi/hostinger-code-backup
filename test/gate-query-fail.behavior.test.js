'use strict';
// ============================================================================
// test/gate-query-fail.behavior.test.js — GATE-QUERY-FAIL
//   العيب: فشل قراءة المتحصّل كان بيترجع `[]` ⇒ «مفيش مستحقات» ⇒ بوابة الفلوس بتعدّي
//   على العميان (open by default). الإصلاح `254f2544`: الفشل يطلع 500 مقفول.
// ============================================================================
const H = require('./_evharness').boot('gatefail');
const D = H.D;
const K = require('../compute');
const PG = require('../paygate');

H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('offers', { code: 'OF-1', client: 'C1', date: '2026-12-01', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'مقبول', state: 'مقبول' });
H.ins('operations', { code: 'OP-1', offer: 'OF-1', client: 'C1', date: '2026-12-02', status: 'تم التسليم', approval: 'معتمد', c_rate: 10000, tons: 1, price: 10000, calc: 'بالوزن (طن)' });
const comp = K.computeAll();

// الحالة السليمة: القراءة شغالة
let ok = null, err0 = null;
try { ok = PG.paidFor(comp, 'OP-1'); } catch (e) { err0 = e; }
H.ok(!!(err0 === null && ok && typeof ok.collected === 'number'), 'GATE-QUERY-FAIL: القراءة السليمة بترجّع متحصّل رقمي', err0 ? String(err0.message).slice(0, 80) : (ok && ok.collected));

// الحالة اللي العيب فيها: القراءة نفسها بتفشل
D.db.exec('ALTER TABLE ledger RENAME TO ledger_bak');
let res = null, err = null;
try { res = PG.paidFor(comp, 'OP-1'); } catch (e) { err = e; }
H.ok(err !== null, 'GATE-QUERY-FAIL: فشل قراءة المتحصّل بيرمي (مش بيرجع صفر بصمت)', err ? String(err.message).slice(0, 90) : 'رجّع ' + JSON.stringify(res).slice(0, 80));
H.ok(!!(err && Number(err.status) === 500 && String(err.code || '') === 'GATE_DATA_UNAVAILABLE'), 'GATE-QUERY-FAIL: الخطأ ٥٠٠ GATE_DATA_UNAVAILABLE (بوابة مقفولة)', err && { status: err.status, code: err.code });
D.db.exec('ALTER TABLE ledger_bak RENAME TO ledger');

H.done('GATE-QUERY-FAIL');
