'use strict';
// TRIP-SUPPLIER-NOT-SET-ON-ASSIGN (٣٠/١٢/٢٠٢٦): مورد النقلة لازم يتحدد من العربية وقت الإسناد.
// العربية اللي مالهاش مورد ← المالك هو المورّد (compute.js) — من غير كده operator.name في البوليصة فاضي.
const path = require('node:path');
const DIR = require('./_drill').mk('tripsupplier-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('tripsupplier');
const K = require('../compute');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

try {
  // طرف مورد + طرف مالك
  H.ins('parties', { code: 'SP-T1', name: 'مورد اختبار', type: 'مورد', status: 'نشط' });
  H.ins('parties', { code: 'OW-T1', name: 'مالك اختبار', type: 'مالك فرد', status: 'نشط' });
  // عربية بمورد
  H.ins('trucks', { code: 'TRK-T1', head_plate: 'س ص ع 1001', type: 'جامبو', status: 'متاحة', supplier: 'SP-T1', owner1: 'OW-T1', tons: 25 });
  // عربية بلا مورد — المالك هو المورّد
  H.ins('trucks', { code: 'TRK-T2', head_plate: 'س ص ع 1002', type: 'جامبو', status: 'متاحة', supplier: null, owner1: 'OW-T1', tons: 25 });
  H.ins('operations', { code: 'OP-T1', truck: 'TRK-T1', status: 'جديد', start_date: '2026-12-30' });
  H.ins('operations', { code: 'OP-T2', truck: 'TRK-T2', status: 'جديد', start_date: '2026-12-30' });

  const c = K.computeAll();
  const o1 = c.R.operations.find((x) => x.code === 'OP-T1') || {};
  const o2 = c.R.operations.find((x) => x.code === 'OP-T2') || {};
  ok(o1.supplier === 'SP-T1', '١) عربية لها مورد ← النقلة بتاخد المورد', o1.supplier);
  ok(o1.supplier_name === 'مورد اختبار', '٢) اسم المورد بيوصل من الكود', o1.supplier_name);
  ok(o2.supplier === 'OW-T1', '٣) عربية بلا مورد ← المالك هو المورّد', o2.supplier);
  ok(o2.supplier_name === 'مالك اختبار', '٤) اسم المالك بيوصل كاسم مورّد', o2.supplier_name);
  ok(!!String(o2.supplier_name || '').trim(), '٥) operator.name في البوليصة مش فاضي');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
