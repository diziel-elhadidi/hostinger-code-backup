'use strict';
// قرار 154711084 #6 (2026-12-16): حالة العربية قايمة موجودة (كانت ناقصة فالـselect فاضي) + صاحب العربية يغيّرها من البوابة.
const fs = require('fs'), path = require('path');
const M = require('../meta');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };
const want = ['متاحة', 'في عملية', 'في صيانة', 'خارج الخدمة'];   // 2026-12-18 (قرار main): أربع قيم صح — «في عملية» مستخدمة في places.js:132
const have = (M.DEFAULT_LISTS && M.DEFAULT_LISTS.truck_status) || [];

ok('١ قايمة truck_status موجودة', Array.isArray(have) && have.length === 4, JSON.stringify(have));
ok('٢ القيم هي الأربعة اللي الكود بيفرّق عليها', want.every(v => have.includes(v)), JSON.stringify(have));
ok('٣ مفيش قيمة زيادة مخترعة', have.length === want.length, JSON.stringify(have));

const meta = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
ok('٤ حقل trucks.status بياخد قايمة truck_status', /F\('status','الحالة','select',\{opts:'truck_status'/.test(meta));

const portal = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok('٥ مسار تعديل الحالة موجود في البوابة لصاحب العربية', /p\[3\] === 'status' && \(kind === 'supplier' \|\| kind === 'owner'\)/.test(portal));
ok('٦ المسار بيتحقق من ملكية العربية', /mineS = require\('\.\/linking'\)\.ownsTruck/.test(portal));

if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK truck-status 6 checks');
