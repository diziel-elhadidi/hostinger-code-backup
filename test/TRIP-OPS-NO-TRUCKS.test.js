'use strict';
// TRIP-OPS-NO-TRUCKS — مكتب التشغيل شايف النقلة ومش شايف عربيتها (تصحيح محمد ٣١/١٢: مكتب التشغيل يشوف عربياته)
//   العربية اللي مربوطة بنقلة المكتب شايفها لازم تبان له، حتى لو مسؤول العربية موظف تاني.
//   node test/TRIP-OPS-NO-TRUCKS.test.js
const SC = require('../scope');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const tX = { code: 'TR-X', ops_emp: 'emp2', trailer: 'TL-X' };   // عربية موظف تاني، مربوطة بنقلة مش مسندة
const tY = { code: 'TR-Y', ops_emp: 'emp2', trailer: 'TL-Y' };   // عربية موظف تاني، مربوطة بنقلة موظف تاني
const tZ = { code: 'TR-Z', ops_emp: 'emp2', trailer: 'TL-Z' };   // عربية موظف تاني، مش مربوطة بأي نقلة
const tA = { code: 'TR-A', ops_emp: null, trailer: 'TL-A' };     // عربية بلا مسؤول
const trucks = [tX, tY, tZ, tA];
const oMine = { code: 'OP-1', ops_emp: null, truck: 'TR-X', supplier: 'SU-1' };        // نقلة المكتب شايفها
const oOther = { code: 'OP-2', ops_emp: 'emp2', truck: 'TR-Y', supplier: 'SU-2' };     // نقلة موظف تاني
const c = {
  R: { trucks, operations: [oMine, oOther] },
  maps: { trucks: new Map(trucks.map(t => [t.code, t])), par: new Map(), lead: new Map(), off: new Map(), ops: new Map([['OP-1', oMine], ['OP-2', oOther]]) }
};
const emp1 = { id: 1230, role: 'operations', employee: 'emp1', lead: false, username: 'qa.ops.1230' };
const lead = { id: 1231, role: 'operations', employee: 'emp1', lead: true, username: 'ops-lead' };
const salesU = { id: 9004, role: 'sales', employee: null, lead: false, username: 'sales-u' };
const dataU = { id: 9003, role: 'data', employee: null, lead: false, username: 'data-u' };

ok(SC.see('trucks', tX, emp1, c) === true, '١) عربية النقلة اللي المكتب شايفها بتظهر له', SC.see('trucks', tX, emp1, c));
ok(SC.see('trucks', tY, emp1, c) === false, '٢) عربية نقلة موظف تاني ما بتظهرش', SC.see('trucks', tY, emp1, c));
ok(SC.see('trucks', tZ, emp1, c) === false, '٣) عربية مش مربوطة بنقلة ما بتظهرش (مفيش أسطول كامل)', SC.see('trucks', tZ, emp1, c));
ok(SC.see('trucks', tA, emp1, c) === true, '٤) العربية بلا مسؤول زي ما هي', SC.see('trucks', tA, emp1, c));
ok(SC.see('trucks', tZ, dataU, c) === true, '٥) حساب data لسه بيشوف الكل', null);
ok(SC.see('trucks', tX, salesU, c) === false, '٦) المبيعات ما بتشوفش عربيات', SC.see('trucks', tX, salesU, c));
ok(SC.see('trucks', tZ, lead, c) === true, '٧) مسؤول المكتب زي ما كان (بيشوف الكل)', null);
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
