'use strict';
// ============================================================================
// test/uj-approval-default.test.js — افتراضي الاعتماد بعد إصلاح ٢٢ ديسمبر ٢٠٢٦
//
// القاعدة (أمر محمد ٢٢ ديسمبر ٢٠٢٦ عبر main — مراجعة الديف على 6b4d42c0..HEAD):
//   • الحقل الفاضي (أو NULL) = «معتمد» بالحرف زي 6b4d42c0 — السجلات الأقدم من نظام الموافقات
//     مستحقاتها بتتحسب. اللي كان بيحصل: isApproved بتقول «معتمد» وdueOf بتقول «بانتظار»
//     فالمستحقات كانت بتتصفّر لسجلات قديمة من غير ما حد يلمسها.
//   • النقلة الجديدة ما بتفضلش فاضية: approve.js (stampNew) بيكتب «بانتظار الموافقة» أو «معتمد»
//     وقت الإنشاء. يعني الفاضي معناه «سجل قديم»، مش «نقلة جديدة».
//   • أي صف مكتوب عليه «بانتظار الموافقة» = صفر مستحقات على العميل · صفر مستحق للمورد · صفر ضريبة
//     (قرار محمد ٢٢ ديسمبر ٢٠٢٦ · 218064477 — لسه شغال زي ما هو).
//   node test/uj-approval-default.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let AS = null; try { AS = require('../approvalstate'); } catch (e) { AS = null; }
ok(!!AS, 'موديول approvalstate موجود (مصدر واحد لحالة الاعتماد)');
if (!AS) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// ---------- ١) الفاضي = معتمد (سلوك 6b4d42c0) ----------
ok(AS.normalize({}) === 'معتمد', 'حقل فاضي = «معتمد» (سجل أقدم من نظام الموافقات)');
ok(AS.normalize({ approval: '' }) === 'معتمد', 'حقل نص فاضي = «معتمد»');
ok(AS.normalize({ approval: '   ' }) === 'معتمد', 'حقل مسافات = «معتمد»');
ok(AS.normalize({ approval: null }) === 'معتمد', 'حقل NULL = «معتمد»');
ok(AS.normalize({ approval: 'معتمد' }) === 'معتمد', '«معتمد» بتفضل «معتمد»');
ok(AS.normalize({ approval: 'بانتظار الموافقة' }) === 'بانتظار الموافقة', '«بانتظار الموافقة» المكتوبة بتفضل زي ما هي');
ok(AS.normalize({ approval: 'مرفوض' }) === 'مرفوض', '«مرفوض» بتفضل «مرفوض»');

// ---------- ٢) الاتساق: isApproved وdueOf على نفس الرأي ----------
ok(AS.isApproved({}) === true && AS.dueOf({ status: 'تم التسليم' }) === true, 'الفاضي: isApproved وdueOf متفقين (ده كان العيب — كانوا متخالفين)');
ok(AS.isApproved({ approval: 'بانتظار الموافقة' }) === false, '«بانتظار» مش معتمدة في isApproved كمان');

// ---------- ٣) المستحقة ----------
ok(AS.dueOf({ approval: 'بانتظار الموافقة', status: 'تم التسليم' }) === false, 'بانتظار الموافقة = صفر مستحقات');
ok(AS.dueOf({ approval: 'مرفوض', status: 'تم التسليم' }) === false, 'مرفوض = صفر مستحقات');
ok(AS.dueOf({ approval: 'معتمد', status: 'تم التسليم' }) === true, 'معتمد + مسلّمة = مستحقة');
ok(AS.dueOf({ approval: 'معتمد', status: 'ملغاة' }) === false, 'الملغاة مستحقتها صفر حتى لو معتمدة');

// ---------- ٤) الأثر في مجاميع الفلوس لسه مربوط بـ_due ----------
const C = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
ok(C.includes('AS.normalizeOp(o)') && C.includes('AS.dueOfOp(o)'), 'compute.js: بيستخدم approvalstate للحالة والمستحق');
ok(/o\.cinv = o\._due && hasC/.test(C), 'فاتورة العميل = صفر لو مش مستحقة');
ok(/o\.sinv = o\._due && hasS/.test(C), 'فاتورة المورد = صفر لو مش مستحقة');
ok(/o\._settled = o\._due && o\.settled === 'نعم'/.test(C) && /o\.s_payable = o\._spay \? o\.sinv : 0/.test(C), 'مستحق الصرف للمورد = صفر لو مش مستحقة');
ok(/if \(o\._due\) \{ pushTo\(dueByClient/.test(C), 'تجميع المستحق على الطرفين من النقلات المستحقة بس');
const T = fs.readFileSync(path.join(ROOT, 'tax.js'), 'utf8');
ok(/if \(!o\._due/.test(T), 'الضريبة بتتقفل على _due → غير المعتمدة = صفر ضريبة');

// ---------- ٥) النقلة الجديدة بتاخد حالتها من مسار الإنشاء ----------
const A = fs.readFileSync(path.join(ROOT, 'approve.js'), 'utf8');
ok(/out\.approval = mgr \? OK : PENDING;/.test(A), 'approve.js: السجل الجديد بيتكتب له اعتماده وقت الإنشاء (مش بيفضل فاضي)');
ok(/if \(dual\) \{ out\.approval = PENDING;/.test(A), 'approve.js: العملية اللي محتاجة اعتماد مزدوج بتتكتب «بانتظار»');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
