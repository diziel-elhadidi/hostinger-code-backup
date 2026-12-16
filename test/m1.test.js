'use strict';
// M1 (ثابت): بوابة حد الائتمان — فشل حساب الحد = null (منع)، والحد صفر يمنع الأجل، والكاش يعدّي.
// الاختبار على credit-gate.evaluate نفسه بـstub لـcomputeAll (مش بيلمس القاعدة).
process.env.DATA_DIR = process.env.DATA_DIR || (process.env.HOME + '/domains/test.diziel.app/ops-data');
const fail = [];
const K = require('../compute');
const CG = require('../credit-gate');
const orig = K.computeAll;
const parties = [{ code: 'C-ZERO', name: 'عميل حد صفر', credit_limit: 0, balance: 0, open_wo_value: 0 }];
K.computeAll = () => ({ R: { parties } });
let ev;
ev = CG.evaluate('C-ZERO', 5000, { payTerms: 'آجل بعدد أيام' });
if (!ev || ev.over !== true || !/صفر/.test(String(ev.msg || ''))) fail.push('حد صفر + أجل لازم يمنع (over=true ورسالة فيها «صفر»)');
ev = CG.evaluate('C-ZERO', 5000, { payTerms: 'بعد التفريغ' });
if (!ev || ev.over !== false) fail.push('كاش على حد صفر لازم يعدّي');
parties[0].credit_limit = 100000;
ev = CG.evaluate('C-ZERO', 5000, { payTerms: 'آجل بعدد أيام' });
if (!ev || ev.over !== false) fail.push('حد ١٠٠٠٠٠ + أجل لازم يعدّي');
K.computeAll = () => { throw new Error('compute failed'); };
ev = CG.evaluate('C-ZERO', 5000, { payTerms: 'بعد التفريغ' });
if (ev !== null) fail.push('فشل computeAll لازم يرجّع null (منع مش عدّي)');
K.computeAll = orig;
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK m1 4 checks');
