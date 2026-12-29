'use strict';
// test/PRICE-APPROVE-ROUTE-WIRED.test.js — مسار اعتماد سعر العميل لازم يكون موصول فعلًا.
// البند CLIENT-PRICE-APPROVAL-NO-UI: priceapprove.js فيه route() بيعرف offers/<كود>/price-approve،
// بس عمره ما اتوصل بديسپاتش server.js — يعني المسار مش موجود على السيرفر، والزرار بينادي 404.
const fs = require('fs'), path = require('path');
let okc = 0, bad = 0;
const ok = (c, m, x) => { if (c) { okc++; console.log('✓ ok ' + m); } else { bad++; console.log('✗ FAIL ' + m + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const PA = fs.readFileSync(path.join(__dirname, '..', 'priceapprove.js'), 'utf8');
const at = S.indexOf("require('./priceapprove').route(");
ok(at > 0, '١) server.js بيديسپاتش priceapprove.route');
ok(at > 0 && /u: getUser\(req\)/.test(S.slice(at, at + 300)), '٢) الديسپاتش بيمرر المستخدم الحالي (u) للحارس');
ok(/p\[0\] !== 'offers' \|\| p\[2\] !== 'price-approve'/.test(PA), '٣) المسار بيعرف offers/<كود>/price-approve');
ok(/if \(!canApprove\(u\)\)/.test(PA), '٤) POST محمي بـcanApprove');
ok(/state: stateOf\(f\)/.test(PA), '٥) GET بيرجّع حالة الاعتماد');
ok(/INSERT INTO offer_price_approvals/.test(PA), '٦) POST بيكتب صف الاعتماد (by · at · note)');
ok(at > S.indexOf("require('./offers-accept').route("), '٧) الديسپاتش جوه بلوك الـAPI (بعد مسارات الطلبات)');
console.log('\nCOUNTER ok=' + okc + ' bad=' + bad);
process.exit(bad ? 1 : 0);
