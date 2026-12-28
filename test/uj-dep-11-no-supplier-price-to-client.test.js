'use strict';
// test/uj-dep-11-no-supplier-price-to-client.test.js — UJ-DEP-11
// البند: مقارنة عروض الموردين (الأقل · الأعلى · المتوسط). الخطر: لو الأرقام دي وصلت للعميل يبقى تسريب سعر مورد.
// الاختبار يثبت البوابات بالكود: أرقام الموردين خلف seeS (مالية/تشغيل) · أرقام العميل خلف seeC (مالية/مبيعات) ·
// والهامش خلف seeAll (مالية بس) · وسعر المورد على مسار النقلة بيتبعت للمورد بس.
const fs = require('node:fs'), path = require('node:path');
const QS = fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8');
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) تعريف بوابات الرؤية
const seeS = (QS.match(/const seeS = \(u\) => ([^;]+);/) || [,''])[1];
const seeC = (QS.match(/const seeC = \(u\) => ([^;]+);/) || [,''])[1];
const seeAll = (QS.match(/const seeAll = \(u\) => ([^;]+);/) || [,''])[1];
ok(/FINANCE\.includes\(u\.role\) \|\| u\.role === 'operations'/.test(seeS), 'أرقام الموردين: مالية + تشغيل بس (seeS)', seeS);
ok(/FINANCE\.includes\(u\.role\) \|\| u\.role === 'sales'/.test(seeC), 'أرقام العملاء: مالية + مبيعات بس (seeC)', seeC);
ok(/FINANCE\.includes\(u\.role\)/.test(seeAll), 'الهامش: مالية بس (seeAll)', seeAll);
ok(!/portal|client/.test(seeS + seeC), 'UJ-DEP-11: دور العميل (portal) مش داخل في أي بوابة أسعار');

// ٢) أرقام المقارنة نفسها محجوبة بالبوابة
const _cmpLine = (QS.match(/if \(seeS\(u\)\) \{[^\n]*CMP\.lowest[^\n]*/) || [''])[0];
ok(/CMP\.lowest/.test(_cmpLine) && /CMP\.highest/.test(_cmpLine) && /CMP\.average/.test(_cmpLine) && /CMP\.median/.test(_cmpLine),
  'UJ-DEP-11: الأقل/الأعلى/المتوسط/الوسيط كلهم جوه بوابة seeS', _cmpLine.slice(0, 120));
ok(/if \(seeS\(u\)\) \{ r\.price = q\.price/.test(QS), 'UJ-DEP-11: سعر عرض المورد نفسه جوه بوابة seeS');
ok(/if \(seeC\(u\)\) \{ s\.lowest_client/.test(QS), 'أرقام العميل جوه بوابة seeC');
ok(/if \(seeAll\(u\)\) \{[^\n]*s\.margin/.test(QS), 'الهامش جوه بوابة seeAll');

// ٣) سعر المورد على مسار النقلة: للمورد بس
ok(/perms\.accounts && kind === 'supplier'\)[\s\S]{0,140}supplier_price/.test(PORTAL), 'portal.js: سعر المورد بيتسلم للمورد بس (kind=supplier)');
ok(/perms\.accounts && kind === 'client'\)[\s\S]{0,140}c_cur/.test(PORTAL), 'portal.js: العميل بياخد عملته وسعره هو (c_cur)');

// ٤) مسار عروض الأسعار في البوابة للمورد بس
ok(/p\[1\] === 'quotes' && p\[2\] && kind === 'supplier'/.test(PORTAL), 'مسار portal/quotes مقصور على المورد');

console.log('\n' + pass + ' ok · ' + fail + ' failed');
process.exit(fail ? 1 : 0);
