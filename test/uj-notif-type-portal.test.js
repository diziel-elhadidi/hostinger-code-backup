'use strict';
// test/uj-notif-type-portal.test.js — 2026-12-22 · UJ-NOTIF-TYPE (portal.js)
// المركز الجديد بيصنّف بالأنواع: كل إشعار من بوابة الأطراف لازم يكون معاه type،
// والمستلم الفاضي يتسجل notify_skipped_no_recipients بدل ما الإشعار يضيع.
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ١) الهيلبر
ok(src.indexOf('function _notifyTyped(to, n, type)') > 0, 'هيلبر _notifyTyped موجود');
ok(src.indexOf("notify_skipped_no_recipients") > 0, 'تسجيل المستلم الفاضي موجود');
ok(/if \(!list\.length\)/.test(src), 'الفحص قبل الإرسال');
ok(src.indexOf('Object.assign({}, n, { type })') > 0, 'النوع بيتحط على الإشعار');

// ٢) مفيش نداء قديم بلا نوع

const bareAll = src.match(/NT[0-9a-z]*\.safe\(\(\) => NT[0-9a-z]*\.notify\(/g) || [];
ok(bareAll.length === 1 && bareAll[0].indexOf('NTm') === 0, 'الوحيد الباقي هو سطر الهيلبر', bareAll.length);
ok(src.indexOf('NTm.notify(list, Object.assign') > 0, 'مفيش NT.notify بره الهيلبر');

// ٣) عدد النداءات المصنّفة وأنواعها
const calls = src.match(/_notifyTyped\(/g) || [];
ok(calls.length === 26, '٢٥ نداء + الهيلبر = ٢٦ (الزيادة: إشعار ٢٦٦٥ «طلب إضافي»)', calls.length);
const ALLOWED = ['trip', 'account', 'contract', 'offers', 'approvals', 'incident', 'drivers'];
const types = (src.match(/, '(trip|account|contract|offers|approvals|incident|drivers)'\)/g) || []).map((x) => x.slice(3, -2));
ok(types.length === 25, '٢٥ نوع متسجل', types.length);
ok(types.every((x) => ALLOWED.indexOf(x) >= 0), 'كل الأنواع من القايمة', JSON.stringify([...new Set(types)]));
ok(types.indexOf('other') < 0, 'مفيش other');

// ٤) العيّنات اللي بتثبت الربط الصح (وسم ← نوع)
const pairs = [
  ["tag: 'geo-' + code }, 'trip'", 'تنبيه موقع العربية = trip'],
  ["tag: 'setok-' + o.code }, 'trip'", 'موافقة/رفض التسوية = trip'],
  ["tag: 'det-' + o.code + '-trip' }, 'trip'", 'العطلة للمورد = trip'],
  ["tag: 'unloadpapers-' + code }, 'offers'", 'أوراق التفريغ = offers'],
  ["tag: 'drvlink-ok-' + r.id }, 'drivers'", 'قبول ربط السائق = drivers'],
  ["tag: 'drvlink-no-' + r.id }, 'drivers'", 'رفض ربط السائق = drivers'],
  ["tag: 'drvunlink-' + id }, 'drivers'", 'طلب فك الربط = drivers'],
];
pairs.forEach(([needle, label]) => ok(src.indexOf(needle) > 0, label, needle));

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
