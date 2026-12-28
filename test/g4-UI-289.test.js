'use strict';
// test/g4-UI-289.test.js — UI-289: كشف الحساب ظاهر في ٣ أماكن بنفس الأرقام
//   (#/account · «الدفع › كشف الحساب» · «غرفتي»). المطلوب: مكان واحد.
const { src, ok, done } = require('./_g4');
const A = src('public/app.js');
const places = [];
if (/if \(k === 'account'\)[^\n]*portalAccount\(/.test(A)) places.push('route #/account → portalAccount()');
if (/portalPay[\s\S]{0,600}sub\('statement', 'كشف الحساب'\)/.test(A)) places.push('«الدفع › كشف الحساب» (تبويب في portalPay)');
if (/كشف الحساب والفواتير/.test(A)) places.push('«غرفتي» → لوحة كشف الحساب والفواتير');
ok(places.length === 1, 'UI-289 · كشف الحساب في مكان واحد بس', places);
done('UI-289');
