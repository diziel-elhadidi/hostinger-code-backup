'use strict';
// test/supplier-pay-confirm.test.js — سداد المورد فوق سقف التأكيد ما ينفذش لوحده (أمر main 2026-12-18).
const fs = require('node:fs');
const path = require('node:path');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-suppay');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const SG = require('../spendgate');
const MC = require('../moneyconfirm');

// ١) دالة القرار موجودة ومصدّرة
ok(typeof SG.supplierPayNeedsReview === 'function', 'دالة قرار سداد المورد موجودة في spendgate');

// ٢) السلوك مع الإعدادات الحية على برود: مفعّل + سقف ٥٠٠٠٠
const live = { money_owner_confirm: true, money_confirm_threshold: 50000 };
ok(SG.supplierPayNeedsReview(live, 60000) === true, 'سداد ٦٠٠٠٠ فوق السقف → محتاج اعتماد');
ok(SG.supplierPayNeedsReview(live, 50000) === true, 'عند السقف بالظبط → محتاج اعتماد (≥)');
ok(SG.supplierPayNeedsReview(live, 30000) === false, 'سداد ٣٠٠٠٠ تحت السقف → يعدي عادي');
ok(SG.supplierPayNeedsReview(live, 49999) === false, 'سداد ٤٩٩٩٩ تحت السقف → يعدي');

// ٣) لو المفتاح مطفي: مفيش اعتماد مطلوب
ok(SG.supplierPayNeedsReview({ money_owner_confirm: false, money_confirm_threshold: 50000 }, 999999) === false, 'المفتاح مطفي → مفيش اعتماد');

// ٤) مبالغ غلط متعديش بصمت
ok(SG.supplierPayNeedsReview(live, 'abc') === false, 'مبلغ مش رقم → مش بيفتح اعتماد (وبيتوقف في التحقق العادي)');

// ٥) السيرفر بيستخدمها على قيد «سداد لمورد»
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/supplierPayNeedsReview\(_S, _amt\)/.test(SRV), 'السيرفر بينادي القرار على القيد');
ok(/String\(out\.type \|\| ''\) === 'سداد لمورد'/.test(SRV), 'الشرط على نوع القيد «سداد لمورد» بس');
ok(/out\.review = 'بانتظار الاعتماد'/.test(SRV), 'فوق السقف → القيد يتحول «بانتظار الاعتماد»');

// ٦) القيد المعتمد مش بيتعدل — يعني التحويل مش هيعدي بصمت
ok(/القيد معتمد ولا يمكن تعديله/.test(SRV), 'حارس تعديل القيد المعتمد موجود');

console.log('\nسداد المورد: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
