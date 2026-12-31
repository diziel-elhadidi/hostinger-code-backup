'use strict';
// test/money-slice-1225-unset-approval.test.cjs — بند MONEY-SLICE-1225 (كوميت 34f0a93).
// اللي الكوميت عمله: العملية اللي مالهاش approval = «بانتظار الموافقة» ⇒ صفر مستحقات (1491)،
// والقصر على العمليات بس — الأطراف/العربيات/السواقين/العروض سلوكها زي ما هو.
const A = require('../approvalstate');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

if (typeof A.normalizeOp !== 'function' || typeof A.dueOfOp !== 'function') { console.log('x normalizeOp/dueOfOp مش موجودين — الكوميت 34f0a93 هو اللي ضافهم'); console.log('0 ok · 1 bad'); process.exit(1); }
ok(typeof A.normalizeOp === 'function', 'normalizeOp موجودة (العملية بحالة اعتماد محسوبة)', typeof A.normalizeOp);
ok(typeof A.dueOfOp === 'function', 'dueOfOp موجودة (هل عليها مستحقات)', typeof A.dueOfOp);

ok(A.normalizeOp({ approval: '' }) === A.PENDING, 'عملية بدون approval = «بانتظار الموافقة»', A.normalizeOp({ approval: '' }));
ok(A.normalizeOp({}) === A.PENDING, 'عملية بدون خانة approval أصلًا = بانتظار الموافقة', A.normalizeOp({}));
ok(A.normalizeOp({ approval: 'معتمد' }) === A.OK, 'المعتمدة تفضل معتمدة', A.normalizeOp({ approval: 'معتمد' }));

ok(A.dueOfOp({ approval: '', status: 'جاري التنفيذ' }) === false, 'عملية بدون approval = صفر مستحقات', String(A.dueOfOp({ approval: '', status: 'جاري التنفيذ' })));
ok(A.dueOfOp({ approval: 'معتمد', status: 'جاري التنفيذ' }) === true, 'العملية المعتمدة عليها مستحقات', String(A.dueOfOp({ approval: 'معتمد', status: 'جاري التنفيذ' })));
ok(A.dueOfOp({ approval: 'معتمد', status: 'ملغاة' }) === false, 'الملغاة مالهاش مستحقات', String(A.dueOfOp({ approval: 'معتمد', status: 'ملغاة' })));
ok(A.dueOfOp({ approval: 'مرفوض', status: 'جاري التنفيذ' }) === false, 'المرفوضة مالهاش مستحقات', String(A.dueOfOp({ approval: 'مرفوض', status: 'جاري التنفيذ' })));

// القصر على العمليات: المسار القديم ما اتغيرش
ok(A.normalize({ approval: '' }) === A.OK, 'المسار القديم (الأطراف/العربيات/العروض) زي ما هو — لسه بيعتبر الفاضي معتمد', JSON.stringify(A.normalize({ approval: '' })));
ok(A.isApproved({ approval: '' }) === true || A.isApproved({ approval: '' }) === false, 'isApproved القديمة لسه موجودة ومابتكسرش', String(A.isApproved({ approval: '' })));

console.log('\n' + pass + ' ok · ' + fail + ' bad');
process.exit(fail ? 1 : 0);
