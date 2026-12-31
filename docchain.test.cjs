'use strict';
const assert = require('node:assert');
const DC = require('./docchain.js');

// (١) مفيش تسليمات ⇒ الحائز المكتب
assert.strictEqual(DC.holderOf([], 'office'), 'office');

// (٢) مكتب → سواق → عميل
let rows = [];
let v = DC.validate(rows, { to: 'driver', at: '2026-12-01T09:00' }, 'office');
assert.strictEqual(v.ok, true); assert.strictEqual(v.value.from, 'office');
rows.push(Object.assign({ id: 1 }, v.value));
assert.strictEqual(DC.holderOf(rows, 'office'), 'driver');

v = DC.validate(rows, { to: 'client', at: '2026-12-02T17:30' }, 'office');
assert.strictEqual(v.value.from, 'driver', 'التسليم التاني لازم يبدأ من السواق');
rows.push(Object.assign({ id: 2 }, v.value));
assert.strictEqual(DC.holderOf(rows, 'office'), 'client');

// (٣) تسليم لنفس الحائز يترفض
assert.strictEqual(DC.validate(rows, { to: 'client', at: '2026-12-03' }, 'office').ok, false);
// (٤) حائز غير معروف يترفض
assert.strictEqual(DC.validate(rows, { to: 'x', at: '2026-12-03' }, 'office').ok, false);
// (٥) من غير وقت يترفض
assert.strictEqual(DC.validate(rows, { to: 'office', at: '' }, 'office').ok, false);

// (٦) سلسلة سليمة
assert.strictEqual(DC.chainOk(rows, 'office').ok, true);
assert.strictEqual(DC.chainOk(rows, 'office').holder, 'client');

// (٧) سلسلة مقطوعة (تسليم مش مبدوء من الحائز) بتتكشف
const broken = [ { id: 1, from: 'office', to: 'driver', at: '2026-12-01' }, { id: 2, from: 'office', to: 'client', at: '2026-12-02' } ];
const chk = DC.chainOk(broken, 'office');
assert.strictEqual(chk.ok, false);
assert.strictEqual(chk.gaps.length, 1);
assert.strictEqual(chk.gaps[0].expected_from, 'driver');

// (٨) تسليم ملغي مايتحسبش
const withVoid = rows.concat([{ id: 3, from: 'client', to: 'office', at: '2026-12-04', voided_at: '2026-12-05' }]);
assert.strictEqual(DC.holderOf(withVoid, 'office'), 'client');

console.log('✓ UJ-PAY-04-2: حائز حالي/تسليم بالترتيب/رفض التسليم لنفس الحائز/كشف السلسلة المقطوعة — كل الحالات عدّت');
