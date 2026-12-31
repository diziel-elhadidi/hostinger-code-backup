'use strict';
// P10 · CLIENT-CALCULATOR — حاسبة العميل (calcest.js): بتقرا من نفس التعريفة المرجعية، ومبتخترعش رقم.
const CE = require('../calcest.js');
const RT = require('../reftariff.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

const fn = CE.estimate || CE.calc || CE.of || (CE.default && CE.default.estimate);
ok(typeof fn === 'function', 'فيه دالة تقدير في calcest', Object.keys(CE).join(','));

const dest = RT.ROWS[0];
const r = fn({ from: RT.ORIGIN, to: dest.name, tons: RT.TONS, truck: RT.TRUCK });
console.log('  (النتيجة: ' + JSON.stringify({ covered: r.covered, km: r.distance_km, range: r.range }).slice(0, 160) + ')');
ok(r.ok !== false, 'التقدير رجع نتيجة صالحة', JSON.stringify(r).slice(0, 100));
ok(r.covered === true, 'المسار مغطى بالتعريفة المرجعية', String(r.covered));
ok(!!r.range && +r.range.low === RT.indicative(dest.price).indicative_min, 'المدى محسوب من نفس التعريفة (مش رقم مخترع)', JSON.stringify(r.range));
ok(r.distance_km === dest.km, 'المسافة من نفس مصدر التعريفة', 'km=' + r.distance_km);

const noTons = fn({ from: RT.ORIGIN, to: dest.name, tons: 10, truck: RT.TRUCK });
console.log('  (حمولة ١٠ طن: ' + JSON.stringify({ covered: noTons.covered, range: noTons.range }) + ')');
ok(noTons.covered !== true || noTons.range == null, 'حمولة بره تكوين التعريفة مالهاش رقم من التعريفة', JSON.stringify(noTons.range));

console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-client-calc — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : (pass ? 0 : 2));
