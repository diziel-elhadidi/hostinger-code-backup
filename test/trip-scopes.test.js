'use strict';
// قرار 2026-12-17: نطاق النقلة (trip_scopes) — القايمة كانت ناقصة فـ external.js:34 كان بيرمي TypeError ⇒ 500 لكل POST رحلة خارجية،
// وأي نطاق غلط كان بيرجع «داخلي» في سكوت. القايمة من الإعدادات لو موجودة، والافتراضية احتياطي.
const M = require('../meta');
const fs = require('fs'), path = require('path');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };

const want = ['داخلي', 'دولي', 'رفح'];
const have = M.DEFAULT_LISTS.trip_scopes || [];
ok('١ القايمة موجودة', Array.isArray(have) && have.length === 3, JSON.stringify(have));
ok('٢ القيم هي التلاتة اللي الكود بيفرّق عليها', want.every((v) => have.includes(v)), JSON.stringify(have));
ok('٣ مفيش «عقود» (دي قايمة حقول إضافية مش نطاق)', have.indexOf('عقود') < 0, JSON.stringify(have));
ok('٤ مفيش قيمة زيادة مخترعة', have.length === want.length, JSON.stringify(have));

ok('٥ الافتراضي من غير إعدادات = القايمة الافتراضية', JSON.stringify(M.tripScopes()) === JSON.stringify(want), JSON.stringify(M.tripScopes()));
ok('٦ الافتراضي مع lists فاضية = القايمة الافتراضية', JSON.stringify(M.tripScopes({})) === JSON.stringify(want));
ok('٧ الإعدادات بتغلب لو فيها نطاقات', JSON.stringify(M.tripScopes({ trip_scopes: ['داخلي', 'دولي', 'رفح', 'سيناء'] })) === JSON.stringify(['داخلي', 'دولي', 'رفح', 'سيناء']));
ok('٨ الإعدادات الفاضية مش بتلغي الافتراضي', JSON.stringify(M.tripScopes({ trip_scopes: [] })) === JSON.stringify(want));
ok('٩ القايمة الراجعة نسخة مش المرجع نفسه', (() => { const a = M.tripScopes(); a.push('x'); return M.tripScopes().length === 3; })());

const ext = fs.readFileSync(path.join(__dirname, '..', 'external.js'), 'utf8');
ok('١٠ مفيش رجوع صامت لـ«داخلي» على نطاق غلط', ext.indexOf("? body.trip_scope : 'داخلي'") < 0);
ok('١١ فيه رفض برسالة فيها المسموح', /throw bad\('نطاق النقلة «' \+ clip\(rawScope, 40\) \+ '» مش معروف — المسموح: ' \+ scopes\.join\(' · '\)\)/.test(ext));
ok('١٢ القايمة بتتقرا من الإعدادات في مسار الإنشاء', /const scopes = M\.tripScopes\(\(D\.getSettings\(\) \|\| \{\}\)\.lists \|\| \{\}\);/.test(ext));

if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK trip-scopes 12 checks');
