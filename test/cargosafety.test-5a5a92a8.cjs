'use strict';
/**
 * test/cargosafety.test.cjs — اختبار موتور قواعد السلامة (بند 194)
 * node test/cargosafety.test.cjs
 */

const assert = require('assert');
const cs = require('../cargosafety.js');

let pass = 0;
let fail = 0;
const failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('ok   ' + name); }
  catch (e) { fail++; failures.push(name + ' → ' + e.message); console.log('FAIL ' + name + ' → ' + e.message); }
}

// قواعد على شكل صفوف الجدول الحقيقية
const RULES = [
  { id: 1, cargo: 'HAZMAT', trailer: null, kind: 'docs', docs: ['adr_permit', 'msds'], condition: 'بضاعة خطرة', action: 'تصريح ADR وصحيفة بيانات سلامة', severity: 'block', active: true },
  { id: 2, cargo: 'HAZMAT', trailer: 'TANKER', kind: 'docs', docs: ['tank_calibration'], condition: 'خطرة في صهريج', action: 'شهادة معايرة صهريج', severity: 'block', active: true },
  { id: 3, cargo: 'FERTILIZER', trailer: 'TANKER', kind: 'block', docs: [], condition: 'أسمدة في صهريج', action: 'ممنوع: خطر تلوث', severity: 'block', active: true },
  { id: 4, cargo: 'CHILLED', trailer: 'REEFER', kind: 'docs', docs: ['temp_record'], condition: 'مبردة', action: 'سجل حرارة', severity: 'warn', active: true },
  { id: 5, cargo: 'STEEL', trailer: null, kind: 'docs', docs: ['lashing_check'], condition: 'حديد', action: 'تأكيد تثبيت', severity: 'warn', active: true },
  { id: 6, cargo: '*', trailer: null, kind: 'docs', docs: [], condition: 'قاعدة معطلة', action: '', severity: 'block', active: false }
];

test('طلب سليم من غير قواعد مطبقة → يمشي', function () {
  const r = cs.evaluate({ cargo: 'GENERAL', trailer: 'CURTAIN', documents: [] }, { rules: RULES });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.rulesChecked, 0);
});

test('بضاعة خطرة من غير مستندات → مرفوض والناقص بالاسم', function () {
  const r = cs.evaluate({ cargo: 'HAZMAT', trailer: 'CURTAIN', documents: [] }, { rules: RULES });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.blocked, [1]);
  assert.deepStrictEqual(r.missing[0].docs, ['adr_permit', 'msds']);
});

test('بضاعة خطرة بمستندات كاملة → يمشي', function () {
  const r = cs.evaluate({ cargo: 'HAZMAT', trailer: 'CURTAIN', documents: ['ADR_PERMIT', 'msds'] }, { rules: RULES });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.blocked.length, 0);
});

test('قاعدة مربوطة بمقطورة بتتطبق على مقطورتها بس', function () {
  const withTanker = cs.evaluate({ cargo: 'HAZMAT', trailer: 'TANKER', documents: ['adr_permit', 'msds'] }, { rules: RULES });
  assert.strictEqual(withTanker.ok, false);
  assert.deepStrictEqual(withTanker.blocked, [2]);
  const withCurtain = cs.evaluate({ cargo: 'HAZMAT', trailer: 'CURTAIN', documents: ['adr_permit', 'msds'] }, { rules: RULES });
  assert.strictEqual(withCurtain.ok, true);
});

test('قاعدة منع مطلقة بتمنع الحالة', function () {
  const r = cs.evaluate({ cargo: 'FERTILIZER', trailer: 'TANKER', documents: [] }, { rules: RULES });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.blocked, [3]);
});

test('قاعدة تحذير مش بتمنع', function () {
  const r = cs.evaluate({ cargo: 'CHILLED', trailer: 'REEFER', documents: [] }, { rules: RULES });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.warnings, [4]);
  assert.strictEqual(r.messages.length, 1);
});

test('قاعدة معطلة مش بتتطبق', function () {
  const r = cs.evaluate({ cargo: 'ANYTHING', trailer: null, documents: [] }, { rules: RULES });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.rulesChecked, 0);
});

test('قاعدة active=0 (زي صفوف القاعدة) مش بتتطبق', function () {
  const rules = [{ id: 21, cargo: 'X', trailer: null, kind: 'block', docs: [], condition: 'شرط', action: 'إجراء', severity: 'block', active: 0 }];
  const r = cs.evaluate({ cargo: 'X', documents: [] }, { rules: rules });
  assert.strictEqual(r.ok, true, 'القاعدة المعطلة بـ0 اتنفذت');
  assert.strictEqual(r.rulesChecked, 0);
});

test('قاعدة active=1 بتتطبق', function () {
  const rules = [{ id: 22, cargo: 'X', trailer: null, kind: 'block', docs: [], condition: 'شرط', action: 'إجراء', severity: 'block', active: 1 }];
  const r = cs.evaluate({ cargo: 'X', documents: [] }, { rules: rules });
  assert.strictEqual(r.ok, false);
});

test('قاعدة بنجمة بتتطبق على كل الأنواع', function () {
  const rules = [{ id: 9, cargo: '*', trailer: null, kind: 'docs', docs: ['x'], condition: 'شرط', action: 'إجراء', severity: 'block', active: true }];
  const r = cs.evaluate({ cargo: 'GENERAL', documents: [] }, { rules: rules });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.blocked, [9]);
});

test('من غير نوع بضاعة → مرفوض بكود واضح', function () {
  const r = cs.evaluate({}, { rules: RULES });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.messages[0].code, 'CARGO_MISSING');
});

test('المستندات بتتقارن من غير حساسية لحالة الحروف', function () {
  const rules = [{ id: 11, cargo: 'OILS', trailer: null, kind: 'docs', docs: ['MSDS'], condition: 'زيوت', action: 'MSDS', severity: 'block', active: true }];
  const r = cs.evaluate({ cargo: 'OILS', documents: ['msds'] }, { rules: rules });
  assert.strictEqual(r.ok, true);
});

test('docs كـJSON نصي بتتفك', function () {
  const rules = [{ id: 12, cargo: 'X', trailer: null, kind: 'docs', docs: '["a","b"]', condition: 'c', action: 'a', severity: 'block', active: true }];
  const r = cs.evaluate({ cargo: 'X', documents: ['a'] }, { rules: rules });
  assert.deepStrictEqual(r.missing[0].docs, ['b']);
});

test('docs كـCSV نصي بتتفك', function () {
  const rules = [{ id: 13, cargo: 'X', trailer: null, kind: 'docs', docs: 'a, b ,c', condition: 'c', action: 'a', severity: 'block', active: true }];
  const r = cs.evaluate({ cargo: 'X', documents: [] }, { rules: rules });
  assert.deepStrictEqual(r.missing[0].docs, ['a', 'b', 'c']);
});

test('rulesFor بترجع قواعد النوع + قواعد النجمة', function () {
  const out = cs.rulesFor('HAZMAT', RULES);
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].trailer, null);
  assert.deepStrictEqual(out[1].docs, ['tank_calibration']);
});

test('ruleStats بيعد القواعد الحقيقية', function () {
  const s = cs.ruleStats(RULES);
  assert.strictEqual(s.total, 5);
  assert.strictEqual(s.docsRules, 4);
  assert.strictEqual(s.blockRules, 1);
  assert.strictEqual(s.trailerScoped, 3);
  assert.strictEqual(s.byCargo.HAZMAT, 2);
});

test('الدالة نقية: مش بتعدل القواعد ولا المدخل', function () {
  const input = { cargo: 'HAZMAT', trailer: 'CURTAIN', documents: ['msds'] };
  const deps = { rules: RULES };
  const b1 = JSON.stringify(input), b2 = JSON.stringify(deps);
  cs.evaluate(input, deps);
  assert.strictEqual(JSON.stringify(input), b1);
  assert.strictEqual(JSON.stringify(deps), b2);
});

test('رسالة الرفض بتقول للتاجر يعمل إيه مش بس إنه ممنوع', function () {
  const r = cs.evaluate({ cargo: 'HAZMAT', documents: [] }, { rules: RULES });
  assert.ok(r.messages[0].ar.indexOf('بضاعة خطرة') === 0);
  assert.ok(r.messages[0].ar.indexOf('تصريح ADR') > -1, 'الرسالة لازم فيها الإجراء');
  assert.ok(r.messages[0].en.indexOf('ADR') > -1, 'الرسالة الإنجليزية لازم تكون إنجليزي فعلي');
});

console.log('');
console.log(pass + ' pass · ' + fail + ' fail');
if (fail > 0) { console.log('failures:'); failures.forEach(f => console.log(' - ' + f)); process.exit(1); }
