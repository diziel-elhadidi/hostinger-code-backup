'use strict';
// ============================================================================
// راوت مقفول بصلاحية لازم يقول «مش عندك صلاحية» — مش «الصفحة غير موجودة»
//   node test/route-permission-message.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

ok(APP.includes('مش عندك صلاحية الشاشة دي'), 'فيه كارت صلاحية واضح');
ok(APP.includes('ودي مش صفحة مفقودة ولا عيب في النظام'), 'الكارت بيقول صراحة إنها مش صفحة مفقودة');
ok(/k === 'bol' && !parts\[1\]/.test(APP), '#/bol من غير كود نقلة ليه رسالته الخاصة');
ok(APP.includes('pageBolPicker'), '#/bol من غير رقم بوليصة بيفتح قايمة اختيار جوه الشاشة');
const iGuard = APP.indexOf("k === 'settings' && ['admin', 'executive']");
const iCard = APP.indexOf('مش عندك صلاحية الشاشة دي');
ok(iGuard > 0 && iCard > iGuard, 'كارت الصلاحية بعد شرط الدور (مش قبله)');
const iEntity = APP.indexOf('else if (S.meta.entities[k])');
ok(iCard < iEntity, 'كارت الصلاحية قبل مسار الكيانات');
const fallback = (APP.match(/else if \(!permCard\(k, main\)\) main\.append\(h\('p', \{\}, 'الصفحة غير موجودة'\)\)/g) || []).length;
ok(fallback === 1, 'مسار السقوط «الصفحة غير موجودة» واحد بس', String(fallback));
const iFallback = APP.indexOf("else if (!permCard(k, main)) main.append(h('p', {}, 'الصفحة غير موجودة'))");
ok(iCard < iFallback && iFallback > 0, 'كارت الصلاحية قبل مسار السقوط');

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
