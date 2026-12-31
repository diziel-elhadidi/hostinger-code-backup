'use strict';
// PRICE-ON-BEHALF (٣٠/١٢/٢٠٢٦، قرار محمد 313616668): المكتب يسعّر — والطريق الطبيعي إن المالك/الوكيل يسعّر.
//   c_rate (سعر العميل) و s_rate (سعر المورد) على النقلة مسموحين لدور التشغيل، وكل كتابة بتتسجل price_on_behalf.
//   باقي الحراس المالية (الأرصدة/القيود/التقارير) ما اتلمستش.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
try {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/_opsPrice/.test(src), '١) استثناء التسعير للمكتب موجود (_opsPrice)');
  ok(/price_on_behalf/.test(src), '٢) الكتابة بتتسجل price_on_behalf في التدقيق');
  ok(/\['c_rate', 's_rate'\]/.test(src), '٣) الحقلين المسموحين هما c_rate و s_rate بس');
  ok(/e !== 'operations'\) return false/.test(src), '٤) الاستثناء على كيان النقلة بس (مش أي شاشة)');
  ok(/forbid\('لا تملك صلاحية تعديل البيانات المالية'\)/.test(src), '٥) بوابة البيانات المالية لسه موجودة لباقي الحقول');
  ok(/if \(_changed\) \{ try \{ D\.audit\(u\.username, 'price_on_behalf'/.test(src), '٦) التدقيق بيتكتب بس لما السعر يتغيّر فعلًا');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
