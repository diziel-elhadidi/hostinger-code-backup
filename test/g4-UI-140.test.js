'use strict';
// test/g4-UI-140.test.js — UI-140: حذف موظف من فريق المشروع مش بضغطة واحدة — لازم تأكيد.
const { src, ok, done } = require('./_g4');
const A = src('public/app.js');
// زرار الشيل في شاشة فريق المشروع: لازم يمر على askConfirm قبل نداء الحذف
const i = A.indexOf('فريق المشروع');
const zone = i > 0 ? A.slice(i, i + 3000) : '';
ok(i > 0, 'شاشة فريق المشروع موجودة');
ok(/await askConfirm\(/.test(zone), 'UI-140 · زرار الحذف بيسأل تأكيد (askConfirm) قبل الحذف');
const ask = zone.indexOf('await askConfirm(');
const del = zone.indexOf("'/team/' + t.id + '/delete'");
ok(ask > -1 && del > ask, 'UI-140 · التأكيد قبل نداء الحذف (مش بعده)', { ask, del });
done('UI-140');
