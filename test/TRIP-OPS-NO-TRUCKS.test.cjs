'use strict';
// TRIP-OPS-NO-TRUCKS — مكتب التشغيل بيشوف كل أسطول الشركة (هو اللي بيسند)، مش العربيات المسندة له بس.
// كان scope.js:94 بيمرّر على opsSet(u,c).trucks، فالعربية المسندة لموظف أوبريشن تاني كانت مختفية عن زميله.
const DIR = require('./_drill').mk('opstrucks-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('opstrucks');
const SC = require('../scope');
const K = require('../compute');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

try {
  H.ins('parties', { code: 'OW-T1', name: 'مالك أ', type: 'مالك فرد', status: 'نشط' });
  H.ins('parties', { code: 'SP-T1', name: 'مورد أ', type: 'مورد', status: 'نشط' });
  // ٣ عربيات: واحدة مسندة لموظف أوبريشن تاني · واحدة مسندة لمكتب تاني · واحدة بدون إسناد
  H.ins('trucks', { code: 'TRK-EMP2', head_plate: 'س ص ع 2001', type: 'جامبو', status: 'متاحة', ops_emp: 'emp2', owner1: 'OW-T1', supplier: 'SP-T1', tons: 25 });
  H.ins('trucks', { code: 'TRK-OTHER', head_plate: 'س ص ع 2002', type: 'جامبو', status: 'متاحة', ops_emp: 'office-b', owner1: 'OW-T1', tons: 25 });
  H.ins('trucks', { code: 'TRK-FREE', head_plate: 'س ص ع 2003', type: 'جامبو', status: 'متاحة', owner1: 'OW-T1', tons: 25 });
  const c = K.computeAll();
  const emp1 = { id: 901, username: 'ops1', role: 'operations', employee: 'emp1' };
  const t1 = c.R.trucks.find((t) => t.code === 'TRK-EMP2');
  const t2 = c.R.trucks.find((t) => t.code === 'TRK-OTHER');
  const t3 = c.R.trucks.find((t) => t.code === 'TRK-FREE');

  ok(!!t1 && SC.see('trucks', t1, emp1, c) === true, '١) موظف أوبريشن بيشوف عربية مسندة لموظف أوبريشن تاني', String(SC.see('trucks', t1, emp1, c)));
  ok(!!t2 && SC.see('trucks', t2, emp1, c) === true, '٢) وبيشوف عربية مسندة لمكتب تشغيل تاني', String(SC.see('trucks', t2, emp1, c)));
  ok(!!t3 && SC.see('trucks', t3, emp1, c) === true, '٣) وبيشوف العربية اللي بدون إسناد', String(SC.see('trucks', t3, emp1, c)));
  const visible = c.R.trucks.filter((t) => SC.see('trucks', t, emp1, c)).map((t) => t.code).sort();
  ok(visible.length === 3, '٤) الأسطول كله ظاهر لمكتب التشغيل (٣ عربيات)', visible.join(','));

  // مفيش توسيع لدور تاني: السيلز/الحسابات زي ما هم
  ok(SC.see('trucks', t1, { id: 902, username: 'sales1', role: 'sales' }, c) === false, '٥) السيلز ما زال مش شايف عربيات', '');
  ok(SC.see('trucks', t1, { id: 903, username: 'acc1', role: 'accountant' }, c) === false, '٦) المحاسب ما زال مش شايف عربيات (زي ما كان)', '');
  ok(SC.see('trucks', t1, { id: 904, username: 'data1', role: 'data' }, c) === true, '٧) دور البيانات زي ما هو', '');
  // ٩) الحد «شركته»: صفوف compute مالهاش عمود شركة/مشروع على العربية، فقايمة الأسطول نفسها هي أسطول الشركة.
  ok(!('project' in (c.R.trucks[0] || {})) && !('company' in (c.R.trucks[0] || {})), '٩) مفيش عمود شركة/مشروع على العربية في الموديل (يعني الأسطول = الشركة)', Object.keys(c.R.trucks[0] || {}).filter((k) => /proj|company|tenant/.test(k)).join(','));

  // والحسابات بتشوف اللي بتشوفه — مفيش أثر جانبي على scopedR
  const sc = SC.scopedR(emp1, c);
  ok(!!sc && Array.isArray(sc.trucks) && sc.trucks.length === 3, '٨) scopedR بيرجّع الأسطول كله لمكتب التشغيل', sc && sc.trucks && sc.trucks.length);
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
