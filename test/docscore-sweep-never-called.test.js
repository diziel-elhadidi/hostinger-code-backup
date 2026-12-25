'use strict';
// ============================================================================
// test/docscore-sweep-never-called.test.js — DOCSCORE-SWEEP-NEVER-CALLED
//   العيب: docscore.sweep كان مبني وصفر نداءات — نوع الإشعار sweep كان ظاهر في الشاشة
//   وعمره ما اتبعت. الإصلاح: تايمر في server.js (UJ-SCORE-02، ٢٢ ديسمبر).
//   التيست ده حارس: لو حد شال التوصيل بيرجع أحمر.
//   node test/docscore-sweep-never-called.test.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const H = require('./_evharness').boot('docsweep');
const DS = require('../docscore');

const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

H.ok('١) server.js بينادي docscore.sweep()', /require\('\.\/docscore'\)\.sweep\(\)/.test(src), /require\('\.\/docscore'\)\.sweep\(\)/.test(src) ? 'موجود' : 'مفيش نداء');
H.ok('١) النداء جوه تايمر (_dsRun)', /const _dsRun = \(\) =>/.test(src) && /setInterval\(_dsRun/.test(src), 'timer=' + /setInterval\(_dsRun/.test(src));
H.ok('٢) sweep موجودة ومصدّرة', typeof DS.sweep === 'function', typeof DS.sweep);

const r = DS.sweep();
H.ok('٢) sweep بترجع نتيجة من غير ما ترمي', !!r && typeof r === 'object', JSON.stringify(r).slice(0, 160));
H.ok('٢) sweep بتقول كم إشعار بعتت', Object.prototype.hasOwnProperty.call(r, 'notified'), JSON.stringify(r).slice(0, 160));

H.done();
