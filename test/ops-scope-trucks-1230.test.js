'use strict';
// OPS-SCOPE-TRUCKS-INVISIBLE — العربية بلا مسؤول تشغيل تظهر لكل مكتب التشغيل (نفس منطق النقلات).
// TRIP-OPS-NO-TRUCKS (٣١ ديسمبر ٢٠٢٦، أمر main): اتوسّع القرار — مكتب التشغيل بيشوف **كل أسطول الشركة**
//   (هو اللي بيسند)، مش العربية اللي بلا مسؤول بس. الشرطين اللي كانوا «مش بيشوف عربية موظف تاني» بقوا «بيشوف»
//   بقرار أحدث؛ التضييق على المبيعات/الحسابات زي ما هو.
const SC = require('../scope');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const tA = { code: 'TR-A', ops_emp: null }, tB = { code: 'TR-B', ops_emp: 'emp1' }, tC = { code: 'TR-C', ops_emp: 'emp2' };
const c = { R: { trucks: [tA, tB, tC], operations: [] }, maps: { trucks: new Map([['TR-A',tA],['TR-B',tB],['TR-C',tC]]), par: new Map(), lead: new Map(), off: new Map(), ops: new Map() } };
const opsNoEmp = { id: 9001, role: 'operations', employee: null, lead: false, username: 'ops-noemp' };
const opsE1 = { id: 9002, role: 'operations', employee: 'emp1', lead: false, username: 'ops-e1' };
const dataU = { id: 9003, role: 'data', employee: null, lead: false, username: 'data-u' };
const salesU = { id: 9004, role: 'sales', employee: null, lead: false, username: 'sales-u' };
ok(SC.see('trucks', tA, opsNoEmp, c) === true, 'مكتب بلا موظف مرتبط يشوف العربية بلا مسؤول', SC.see('trucks', tA, opsNoEmp, c));
ok(SC.see('trucks', tB, opsNoEmp, c) === true, 'وبيشوف عربية موظف تاني (TRIP-OPS-NO-TRUCKS: الأسطول كله)', SC.see('trucks', tB, opsNoEmp, c));
ok(SC.see('trucks', tB, opsE1, c) === true, 'موظف emp1 يشوف عربيته', SC.see('trucks', tB, opsE1, c));
ok(SC.see('trucks', tA, opsE1, c) === true, 'والمكتب يشوف اللي بلا مسؤول', SC.see('trucks', tA, opsE1, c));
ok(SC.see('trucks', tC, opsE1, c) === true, 'وبيشوف عربية emp2 كمان (الأسطول كله لمكتب التشغيل)', SC.see('trucks', tC, opsE1, c));
ok(SC.see('trucks', tA, dataU, c) === true && SC.see('trucks', tC, dataU, c) === true, 'حساب data يشوف الكل', null);
ok(SC.see('trucks', tA, salesU, c) === false, 'مفيش توسيع للمبيعات', SC.see('trucks', tA, salesU, c));
ok(SC.see('trucks', tB, salesU, c) === false, 'المبيعات مش بتشوف عربية موظف', SC.see('trucks', tB, salesU, c));
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
