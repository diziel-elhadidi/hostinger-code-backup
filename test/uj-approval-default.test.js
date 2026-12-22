'use strict';
// ============================================================================
// test/uj-approval-default.test.js — افتراضي الاعتماد: «بانتظار الموافقة»
//
// ⚠️ السلوك اللي الاختبار ده بيقيسه **مقصود بقرار محمد** (٢٢ ديسمبر ٢٠٢٦ · 218064477):
//    نقلة من غير اعتماد = صفر مستحقات على العميل · صفر مستحق للمورد · صفر ضريبة.
//    و«معتمد» بتتكتب من مسار الاعتماد بس (approve.js). ده **مش عيب ومش كسر** — أي حد
//    بيقرا التيست بعد كده لازم يعرف إن الأرقام الصفرية دي هي المطلوب، مش حاجة اتلغت.
//
// قبل التغيير: `o.approval = o.approval || 'معتمد'` (compute.js:374) — أي نقلة بحقل
// اعتماد فاضي كانت بتتحسب معتمدة، فبتطلع عليها مستحقات وضريبة من غير ما حد يعتمدها.
//   node test/uj-approval-default.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let AS = null; try { AS = require('../approvalstate'); } catch (e) { AS = null; }
ok(!!AS, 'موديول approvalstate موجود (مصدر واحد لحالة الاعتماد)');
if (!AS) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// ---------- ١) الافتراضي ----------
ok(AS.normalize({}) === 'بانتظار الموافقة', 'نقلة جديدة من غير حقل اعتماد = «بانتظار الموافقة» (مش «معتمد»)');
ok(AS.normalize({ approval: '' }) === 'بانتظار الموافقة', 'حقل فاضي = بانتظار الموافقة');
ok(AS.normalize({ approval: '   ' }) === 'بانتظار الموافقة', 'حقل مسافات = بانتظار الموافقة');
ok(AS.normalize({ approval: 'معتمد' }) === 'معتمد', '«معتمد» بتفضل «معتمد» (بتتكتب من مسار الاعتماد)');

// ---------- ٢) المستحقة ----------
ok(AS.dueOf({ status: 'تم التسليم' }) === false, 'نقلة غير معتمدة = مش مستحقة → صفر مستحقات على العميل');
ok(AS.dueOf({ approval: 'بانتظار الموافقة', status: 'تم التسليم' }) === false, 'بانتظار الموافقة = صفر مستحقات');
ok(AS.dueOf({ approval: 'مرفوض', status: 'تم التسليم' }) === false, 'مرفوض = صفر مستحقات');
ok(AS.dueOf({ approval: 'معتمد', status: 'تم التسليم' }) === true, 'الاعتماد بيحوّلها لأرقام: معتمد + مسلّمة = مستحقة');
ok(AS.dueOf({ approval: 'معتمد', status: 'ملغاة' }) === false, 'الملغاة مستحقتها صفر حتى لو معتمدة (زي ما كان)');

// ---------- ٣) الأثر في كل مجاميع الفلوس ----------
const C = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
ok(!C.includes("o.approval || 'معتمد'"), 'compute.js: الافتراضي القديم «معتمد» اتشال من السطر');
ok(C.includes('AS.normalize(o)') && C.includes('AS.dueOf(o)'), 'compute.js: بيستخدم approvalstate للحالة والمستحق');
ok(/o\.cinv = o\._due && hasC/.test(C), 'فاتورة العميل = صفر لو مش مستحقة (صفر مستحقات على العميل)');
ok(/o\.sinv = o\._due && hasS/.test(C), 'فاتورة المورد = صفر لو مش مستحقة');
ok(/o\._settled = o\._due && o\.settled === 'نعم'/.test(C) && /o\.s_payable = o\._spay \? o\.sinv : 0/.test(C), 'مستحق الصرف للمورد = صفر لو مش مستحقة (صفر مستحق للمورد)');
ok(/if \(o\._due\) \{ pushTo\(dueByClient/.test(C), 'تجميع المستحق على الطرفين من النقلات المستحقة بس');
const T = fs.readFileSync(path.join(ROOT, 'tax.js'), 'utf8');
ok(/if \(!o\._due/.test(T), 'الضريبة بتتقفل على _due → غير المعتمدة = صفر ضريبة');

// ---------- ٤) النية مكتوبة في الكود نفسه ----------
ok(C.includes('السلوك ده مقصود'), 'compute.js بيقول بالنص إن ده السلوك المقصود — عشان محدش يفتكره كسر');
ok(/«معتمد» بتتكتب من مسار الاعتماد بس/.test(C), 'compute.js بيقول إن «معتمد» من مسار الاعتماد بس');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
