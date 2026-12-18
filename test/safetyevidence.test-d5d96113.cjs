'use strict';
/**
 * test/safetyevidence.test.cjs — اختبار أرقام إثبات بند 194
 * node test/safetyevidence.test.cjs
 */

const assert = require('assert');
const ev = require('../safetyevidence.js');

let pass = 0;
let fail = 0;
const failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('ok   ' + name); }
  catch (e) { fail++; failures.push(name + ' → ' + e.message); console.log('FAIL ' + name + ' → ' + e.message); }
}

const TYPES = [
  { code: 'GENERAL', name_ar: 'بضائع عامة', name_en: 'General cargo' },
  { code: 'HAZMAT', name_ar: 'مواد خطرة', name_en: 'Hazardous (ADR)' },
  { code: 'CEMENT', name_ar: 'أسمنت وكلنكر', name_en: '' }
];

const I18N = { cargo_types: { 'بضائع عامة': ['GENERAL', 'General cargo'], 'مواد خطرة': ['HAZMAT', 'Hazardous (ADR)'] } };

const RULES = [
  { cargo: 'HAZMAT', trailer: null, kind: 'docs', docs: ['adr_permit'], severity: 'block', active: true },
  { cargo: 'HAZMAT', trailer: 'TANKER', kind: 'docs', docs: ['tank_calibration'], severity: 'block', active: true },
  { cargo: 'FERTILIZER', trailer: 'TANKER', kind: 'block', docs: [], severity: 'block', active: true },
  { cargo: 'CHILLED', trailer: 'REEFER', kind: 'docs', docs: ['temp_record'], severity: 'warn', active: true },
  { cargo: 'X', trailer: null, kind: 'docs', docs: [], severity: 'block', active: false }
];

test('بيعد الأنواع والروابط والقواعد', function () {
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: 37, rules: RULES, i18n: I18N });
  assert.strictEqual(r.cargoTypes, 3);
  assert.strictEqual(r.trailerLinks, 37);
  assert.strictEqual(r.safetyRules, 4);
});

test('القواعد المعطلة مش بتتحسب', function () {
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: 0, rules: RULES, i18n: I18N });
  assert.strictEqual(r.rulesByCargo.X, undefined);
});

test('بيعد القواعد المربوطة بمقطورة', function () {
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: 0, rules: RULES, i18n: I18N });
  assert.strictEqual(r.trailerScopedRules, 3);
});

test('بيفصل قواعد المستندات عن قواعد المنع', function () {
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: 0, rules: RULES, i18n: I18N });
  assert.strictEqual(r.docsRules, 3);
  assert.strictEqual(r.blockRules, 1);
});

test('الترجمة الناقصة بتظهر بالاسم', function () {
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: 0, rules: RULES, i18n: I18N });
  assert.deepStrictEqual(r.missingEnglishNames, ['أسمنت وكلنكر']);
  assert.strictEqual(r.missingEnglish, 1);
});

test('نوع عنده name_en في البيانات مش بيتحسب ناقص', function () {
  const types = [{ code: 'A', name_ar: 'أ', name_en: 'A' }];
  const r = ev.evidence({ cargoTypes: types, trailerLinks: 0, rules: RULES, i18n: {} });
  assert.strictEqual(r.missingEnglish, 0);
});

test('ok=false لو مفيش قواعد', function () {
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: 0, rules: [], i18n: I18N });
  assert.strictEqual(r.ok, false);
});

test('ok=false لو فيه ترجمة ناقصة', function () {
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: 37, rules: RULES, i18n: I18N });
  assert.strictEqual(r.ok, false);
});

test('ok=true لما كل حاجة كاملة', function () {
  const i18n = { cargo_types: { 'بضائع عامة': ['GENERAL', 'General cargo'], 'مواد خطرة': ['HAZMAT', 'Hazardous'], 'أسمنت وكلنكر': ['CEMENT', 'Cement & clinker'] } };
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: 37, rules: RULES, i18n: i18n });
  assert.strictEqual(r.ok, true);
});

test('روابط المقطورة ككائن بتتحسب', function () {
  const r = ev.evidence({ cargoTypes: TYPES, trailerLinks: { GENERAL: ['CURTAIN', 'OPEN'], HAZMAT: ['TANKER'] }, rules: RULES, i18n: I18N });
  assert.strictEqual(r.trailerLinks, 3);
});

test('مدخلات فاضية مش بتكسر', function () {
  const r = ev.evidence({});
  assert.strictEqual(r.cargoTypes, 0);
  assert.strictEqual(r.safetyRules, 0);
  assert.strictEqual(r.ok, false);
});

test('الدالة نقية', function () {
  const deps = { cargoTypes: TYPES, trailerLinks: 37, rules: RULES, i18n: I18N };
  const before = JSON.stringify(deps);
  ev.evidence(deps);
  assert.strictEqual(JSON.stringify(deps), before);
});

console.log('');
console.log(pass + ' pass · ' + fail + ' fail');
if (fail > 0) { console.log('failures:'); failures.forEach(f => console.log(' - ' + f)); process.exit(1); }
