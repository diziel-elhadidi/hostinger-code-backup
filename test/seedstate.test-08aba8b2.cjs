'use strict';
/**
 * test/seedstate.test.cjs — حالة الـseed الحقيقية بعد قرار محمد 17 ديسمبر:
 * التحذيرات مفعّلة، وقواعد المنع معطّلة شهر تجربة.
 * الاختبار بيقرا الـseed من cargo.patched.js نفسه (مش نسخة تانية) وبيشغّل الموتور عليه.
 * node test/seedstate.test.cjs
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const cs = require('../cargosafety.js');

let pass = 0, fail = 0;
const failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('ok   ' + name); }
  catch (e) { fail++; failures.push(name + ' → ' + e.message); console.log('FAIL ' + name + ' → ' + e.message); }
}

const src = fs.readFileSync(path.join(__dirname, '..', 'cargo.patched.js'), 'utf8');
const m = src.match(/const SEED_SAFETY_RULES = \[([\s\S]*?)\n\];/);
const seed = eval('[' + m[1] + ']');

// نفس منطق seedSafetyIfEmpty: warn مفعّل، block معطّل
const RULES = seed.map((r, idx) => ({
  id: idx + 1, cargo: r[0], trailer: r[1], kind: r[2], docs: r[3],
  condition: r[4], action: r[5], action_en: r[6], severity: r[7],
  active: r[7] === 'warn' ? 1 : 0
}));

test('الـseed فيه 14 قاعدة: 8 تحذير مفعّل و6 منع معطّل', function () {
  assert.strictEqual(RULES.length, 14);
  assert.strictEqual(RULES.filter(r => r.active === 1).length, 8);
  assert.strictEqual(RULES.filter(r => r.active === 0).length, 6);
  assert.strictEqual(RULES.filter(r => r.severity === 'block' && r.active === 1).length, 0, 'مفيش قاعدة منع مفعّلة');
});

test('كل قاعدة منع ليها إجراء عربي وإنجليزي', function () {
  for (const r of RULES.filter(x => x.severity === 'block')) {
    assert.ok(r.action && r.action.trim(), 'عربي ناقص في ' + r.cargo);
    assert.ok(r.action_en && r.action_en.trim(), 'إنجليزي ناقص في ' + r.cargo);
  }
});

// الطلبات اللي بتقع في قواعد المنع الستة — لازم تعدّي كلها دلوقتي
const BLOCK_ORDERS = [
  { label: 'بضاعة خطرة من غير مستندات', input: { cargo: 'HAZMAT', trailer: 'CURTAIN', documents: [] } },
  { label: 'بضاعة خطرة في صهريج من غير شهادة معايرة', input: { cargo: 'HAZMAT', trailer: 'TANKER', documents: [] } },
  { label: 'كيماويات سائلة في صهريج من غير MSDS', input: { cargo: 'LIQUIDCHEM', trailer: 'TANKER', documents: [] } },
  { label: 'زيوت في صهريج من غير MSDS', input: { cargo: 'OILS', trailer: 'TANKER', documents: [] } },
  { label: 'أسمدة في صهريج (قاعدة منع مطلقة)', input: { cargo: 'FERTILIZER', trailer: 'TANKER', documents: [] } },
  { label: 'معدات ثقيلة على لوبد من غير تصريح', input: { cargo: 'HEAVY', trailer: 'LOWBED', documents: [] } }
];

for (const o of BLOCK_ORDERS) {
  test('بيعدّي دلوقتي (منع معطّل): ' + o.label, function () {
    const r = cs.evaluate(o.input, { rules: RULES });
    assert.strictEqual(r.ok, true, 'الطلب اتمنع رغم إن المنع معطّل');
  });
}

test('التحذيرات بتظهر على الطلبات اللي ليها تحذير', function () {
  const r = cs.evaluate({ cargo: 'CHILLED', trailer: 'REEFER', documents: [] }, { rules: RULES });
  assert.strictEqual(r.ok, true);
  assert.ok(r.warnings.length >= 1, 'لازم يطلع تحذير سجل الحرارة');
});

test('القاعدة نفسها موجودة — لو اتفعّلت بتمنع (الاختبار بيكشف المنع فعلًا)', function () {
  const enabled = RULES.map(r => (r.severity === 'block' ? Object.assign({}, r, { active: 1 }) : r));
  const r = cs.evaluate({ cargo: 'FERTILIZER', trailer: 'TANKER', documents: [] }, { rules: enabled });
  assert.strictEqual(r.ok, false, 'لو المنع اتفعّل لازم الطلب يتوقف');
  assert.ok(r.messages[0].ar.indexOf('اختار مقطورة') > -1, 'الرسالة لازم تقول يعمل إيه');
});

console.log('');
console.log(pass + ' pass · ' + fail + ' fail');
if (fail > 0) { console.log('failures:'); failures.forEach(f => console.log(' - ' + f)); process.exit(1); }
