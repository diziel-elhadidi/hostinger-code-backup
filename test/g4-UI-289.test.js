'use strict';
// test/g4-UI-289.test.js — UI-289: كشف الحساب في مكان واحد، والباقي لينك ليه.
const { src, ok, done } = require('./_g4');
const A = src('public/app.js');
const CR = src('public/clientroom.js');
ok(/if \(k === 'account'\)[^\n]*portalAccount\(/.test(A), 'UI-289 · كشف الحساب الكامل في #/account');
ok(!/tab === 'statement'/.test(A), 'UI-289 · مفيش تبويب كشف حساب تاني في «الدفع»');
ok(/class: 'chip', href: '#\/account'/.test(A), 'UI-289 · تبويب «الدفع» بقى لينك لكشف الحساب');
ok(/class: 'rv-kpi', href: '#\/account'/.test(CR), 'UI-289 · رقم المتبقي في «غرفتي» لينك لكشف الحساب');
ok(/كشف الحساب والفواتير[\s\S]{0,300}href: '#\/account'/.test(A), 'UI-289 · لوحة «حسابي» لينك لكشف الحساب');
done('UI-289');
