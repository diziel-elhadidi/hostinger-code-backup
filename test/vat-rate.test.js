'use strict';
// test/vat-rate.test.js — نسبة الضريبة على البوليصة بتتقرا من الإعدادات (settings.vat_rate)،
// مش رقم مكتوب في الكود. القاعدة: النسبة الافتراضية من الإعداد، والرجوع لـ14% بس لو الإعداد فاضي.
// بيشتغل على قاعدة فاضية في .testdata-vat جوّه الشجرة، مش على test ولا prod.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const DIR = process.env.VATTEST_DIR || path.join(__dirname, '..', '.testdata-vat');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// حارس البيئة بيرفض التشغيل بره مسار السيرفر — نفس البديل اللي test/money-gates.test.cjs بيستخدمه.
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const bol = require('../bol');

let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + ' — ' + (e && e.message)); } }

function snap(rate, vat, total) {
  return { money: { vat_rate: rate, vat: vat, client_prevat: total, vat_base_mode: 'value' } };
}
function setRate(v) { D.setSetting('vat_rate', v, 'test'); }
function clearRate() { D.db.prepare("DELETE FROM settings WHERE k='vat_rate'").run(); }

// ١) الإعداد 15%: بوليصة 15% تعدّي
check('بوليصة 15% بتعدّي لما الإعداد 15%', () => {
  setRate(0.15);
  const r = bol.vatBaseCheck(snap(0.15, 150, 1000), 'T1');
  assert.strictEqual(r.ok, true, 'المتوقع قبول، والنتيجة: ' + JSON.stringify(r));
  assert.strictEqual(r.base, 'total');
});

// ٢) الإعداد 15%: بوليصة 14% تترفض، والرسالة تطبع النسبتين
check('بوليصة 14% بتترفض لما الإعداد 15%', () => {
  setRate(0.15);
  const r = bol.vatBaseCheck(snap(0.14, 140, 1000), 'T2');
  assert.strictEqual(r.ok, false, 'المتوقع رفض');
  assert.ok(/15%/.test(r.why) && /14%/.test(r.why), 'الرسالة لازم تطبع النسبتين: ' + r.why);
});

// ٣) رسالة الوعاء الغلط بتطبع النسبة الفعلية من الإعداد
check('رسالة رفض المبلغ بتطبع النسبة الفعلية 15%', () => {
  setRate(0.15);
  const r = bol.vatBaseCheck(snap(0.15, 140, 1000), 'T3');
  assert.strictEqual(r.ok, false, 'المتوقع رفض: الضريبة 140 مش 15% من 1000');
  assert.ok(/15%/.test(r.why), 'الرسالة لازم تطبع 15% مش 14%: ' + r.why);
  assert.ok(!/14%/.test(r.why), 'ممنوع تطبع 14% وهي مش نسبة الإعداد: ' + r.why);
});

// ٤) الإعداد فاضي: الرجوع لـ14%
check('الإعداد فاضي → الرجوع لـ14%', () => {
  clearRate();
  const r = bol.vatBaseCheck(snap(0.14, 140, 1000), 'T4');
  assert.strictEqual(r.ok, true, 'المتوقع قبول 14% كقيمة رجوع: ' + JSON.stringify(r));
});

// ٥) الإعداد فاضي: 15% تترفض
check('الإعداد فاضي → بوليصة 15% تترفض', () => {
  clearRate();
  const r = bol.vatBaseCheck(snap(0.15, 150, 1000), 'T5');
  assert.strictEqual(r.ok, false, 'المتوقع رفض');
  assert.ok(/14%/.test(r.why), 'الرسالة لازم تطبع نسبة الرجوع 14%: ' + r.why);
});

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
