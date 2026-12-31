'use strict';
// ============================================================================
// test/uj-pay-method.test.js — سيناريو ٦: وسيلة السداد لازم تكون من القايمة
//
// قرار محمد ٢٢ ديسمبر ٢٠٢٦: «تحقق من pay_method ضد القايمة، والقيمة برّاها = رفض
// برسالة تسمّي القيم المسموحة».
// قبل: طلب اتقبل ٢٠٠ بـpay_method='شيك مؤجل ٩٠ يوم' والقايمة فيها ٥ قيم بس —
//       الحقل في meta معرّف text مش select، فتحقق القوايم العام ماكانش بيشتغل عليه.
// بعد: paymethod.js بيتحقق على السيرفر جوه prepare قبل الحفظ، والرسالة بتسمّي القيم.
//   node test/uj-pay-method.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let PM = null; try { PM = require('../paymethod'); } catch (e) { PM = null; }
ok(!!PM, 'موديول paymethod موجود');
if (!PM) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

const L = PM.list();
ok(L.length >= 5, 'القايمة اتقرأت (' + L.length + ' قيم)');
ok(L.indexOf('كاش') >= 0 && L.indexOf('شيك') >= 0, 'القيم الأساسية موجودة: كاش · شيك');

const bad = PM.check('شيك مؤجل ٩٠ يوم');
ok(bad.ok === false && bad.why === 'NOT_IN_LIST', 'سيناريو ٦: «شيك مؤجل ٩٠ يوم» مرفوضة');
ok(String(bad.message).indexOf('كاش') >= 0 && String(bad.message).indexOf('شيك') >= 0, 'الرسالة بتسمّي القيم المسموحة');
ok(String(bad.message).indexOf('#/settings') >= 0, 'الرسالة بتقول للموظف يضيف القيمة من الإعدادات لو محتاجها');

for (const v of L) ok(PM.check(v).ok === true, 'قيمة من القايمة بتعدي: ' + v);
ok(PM.check('').ok === true && PM.check('').why === 'EMPTY', 'فاضي مسموح (مش محدد) — مش قيمة غلط');
ok(PM.check(null).ok === true, 'null مسموح');
ok(PM.check('  كاش  ').ok === true, 'مسافات حوالين القيمة مابتكسرش التحقق');

let threw = null; try { PM.assert('شيك مؤجل ٩٠ يوم'); } catch (e) { threw = e; }
ok(!!threw && threw.code === 'PAY_METHOD_INVALID' && threw.status === 400, 'assert بيرمي PAY_METHOD_INVALID ب400');

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(SRV.indexOf("if (e === 'offers' && 'pay_method' in out) require('./paymethod').assert(out.pay_method);") >= 0, 'server.js: التحقق جوه prepare قبل الحفظ');
ok(/PAY-METHOD-LIST/.test(SRV), 'server.js: التعليق بيسّمى البند والسيناريو');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
console.log('COUNTER ok=' + pass + ' bad=' + fail);   // عدّاد موحّد — البوابة بتقراه
process.exit(fail ? 1 : 0);
