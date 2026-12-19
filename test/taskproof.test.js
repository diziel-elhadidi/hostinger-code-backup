'use strict';
// اختبار بوابات المهام: الغلط يتمنع في السيرفر.
//   node test/taskproof.test.js
const TP = require('../taskproof');
let fails = 0;
const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const LOC = 'مجلد الإثباتات/بند 12';
const URL = 'https://x.test/p.png';

// بانتظار الاعتماد
ok(!!TP.block({}, { status: 'بانتظار الاعتماد' }), 'اعتماد بلا إثبات → مرفوض');
ok(TP.block({}, { status: 'بانتظار الاعتماد' }).status === 400, 'الرفض بكود 400');
ok(!!TP.block({ proof_url: URL }, { status: 'بانتظار الاعتماد' }), 'إثبات بلا مكان توثيق → مرفوض');
ok(!TP.block({ proof_url: URL, proof_location: LOC }, { status: 'بانتظار الاعتماد' }), 'إثبات + مكان توثيق → مسموح');
ok(!!TP.block({ proof_url: '   ' }, { status: 'بانتظار الاعتماد' }), 'إثبات مسافات بس → مرفوض');

// تم التنفيذ — بانتظار التوثيق
ok(!!TP.block({}, { status: 'تم التنفيذ — بانتظار التوثيق' }), 'تم التنفيذ بلا إثبات → مرفوض');
ok(!!TP.block({ proof_url: URL }, { status: 'تم التنفيذ — بانتظار التوثيق' }), 'تم التنفيذ بلا مكان توثيق → مرفوض');
const _fake = { db: { prepare: () => ({ get: () => ({ c: 1 }) }) } };
ok(!!TP.block({ proof_url: URL, proof_location: LOC }, { status: 'تم التنفيذ — بانتظار التوثيق' }), 'تم التنفيذ بإثبات ومكان بس من غير دليل مسجل → مرفوض');
ok(!TP.block({ proof_url: URL, proof_location: LOC }, { status: 'تم التنفيذ — بانتظار التوثيق' }, _fake), 'تم التنفيذ بإثبات ومكان ودليل مسجل → مسموح');

// قيد التنفيذ
ok(!!TP.block({}, { status: 'قيد التنفيذ' }), 'قيد التنفيذ بلا خطة → مرفوض');
ok(!!TP.block({ plan_steps: '  ' }, { status: 'قيد التنفيذ' }), 'خطة مسافات بس → مرفوض');
ok(!TP.block({ plan_steps: '١) كذا ٢) كذا', assignee: 'elhadidi', assignee_type: 'human' }, { status: 'قيد التنفيذ' }), 'قيد التنفيذ بخطة ومُكلَّف → مسموح');
ok(!TP.block({ plan_steps: 'خطة محفوظة', assignee: 'claude', assignee_type: 'agent' }, { status: 'قيد التنفيذ', plan_steps: null }), 'الخطة المحفوظة على المهمة تكفي');

// مراحل مش محكومة
ok(!TP.block({}, { status: 'جديدة' }), 'جديدة مش محكومة');
ok(!TP.block({}, { status: 'معتمد' }), 'معتمد مش محكومة');
ok(!TP.block({}, { title: 'تعديل عنوان' }), 'تعديل من غير تغيير حالة → مسموح');
ok(!!TP.block({ plan_steps: 'خطة' }, { status: 'قيد التنفيذ' }), 'قيد التنفيذ بلا مُكلَّف → مرفوض');
ok(!!TP.block({ plan_steps: 'خطة', assignee: 'الواجهة', assignee_type: 'label' }, { status: 'قيد التنفيذ' }), 'مُكلَّف «تسمية قسم» → مرفوض');
ok(!!TP.block({ plan_steps: 'خطة', assignee: '', assignee_type: 'human' }, { status: 'قيد التنفيذ' }), 'نوع بشري بلا اسم → مرفوض');
ok(!TP.block({ plan_steps: 'خطة', assignee: 'elhadidi', assignee_type: 'human' }, { status: 'قيد التنفيذ' }), 'مُكلَّف بشري → مسموح');
ok(!TP.block({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent' }, { status: 'قيد التنفيذ' }), 'مُكلَّف وكيل → مسموح');
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
