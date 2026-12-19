'use strict';
// اختبار بوابة الإثبات: البند مش بيدخل «بانتظار الاعتماد» من غير دليل.
const TP = require('../taskproof');
let fails = 0;
const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
ok(!!TP.block({ proof_url: '' }, { status: 'بانتظار الاعتماد' }), 'بند بلا إثبات → مرفوض');
ok(TP.block({ proof_url: '' }, { status: 'بانتظار الاعتماد' }).status === 400, 'الرفض بكود 400');
ok(!!TP.block({}, { status: 'بانتظار الاعتماد', proof_url: '   ' }), 'إثبات فيه مسافات بس → مرفوض');
ok(!TP.block({ proof_url: '' }, { status: 'بانتظار الاعتماد', proof_url: 'https://x.test/p.png' }), 'إثبات في نفس الطلب → مسموح');
ok(!TP.block({ proof_url: 'https://x.test/p.png' }, { status: 'بانتظار الاعتماد' }), 'إثبات محفوظ قبل كده → مسموح');
ok(!TP.block({ proof_url: '' }, { status: 'قيد التنفيذ' }), 'الانتقال لمرحلة تانية مش متأثر');
ok(!TP.block({ proof_url: '' }, { title: 'تعديل عنوان' }), 'تعديل من غير تغيير حالة → مسموح');
ok(!TP.block({ proof_url: '' }, { status: 'مكتملة' }), 'مكتملة مش محكومة بالبوابة دي');
ok(!!TP.block({ proof_url: '' }, { status: 'تم التنفيذ — بانتظار التوثيق' }), 'مرحلة «تم التنفيذ» من غير إثبات → مرفوضة');
ok(!TP.block({ proof_url: 'https://x.test/p.png' }, { status: 'تم التنفيذ — بانتظار التوثيق' }), 'مرحلة «تم التنفيذ» بإثبات → مسموحة');
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
