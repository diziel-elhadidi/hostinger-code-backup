'use strict';
// اختبار بوابات المهام: الغلط يتمنع في السيرفر.
//   node test/taskproof.test.js
const TP = require('../taskproof');
let fails = 0;
const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const LOC = 'مجلد الإثباتات/بند 12';
const URL = 'https://x.test/p.png';
const F7 = { req_text: 'مطلوب', sec_audience: 'داخلي', sec_sensitive: 'لا', sec_level: 'عادي', close_criteria: 'معيار', target_output: 'ناتج', target_receiver: 'محمد' };
const PLAN = Object.assign({ sheet_item_no: '810', auto_key: 'plan:810' }, F7);   // مهمة بند خطة برقم + الحقول السبعة

// بانتظار الاعتماد
ok(!!TP.block({}, { status: 'بانتظار الاعتماد' }), 'اعتماد بلا إثبات → مرفوض');
ok(TP.block({}, { status: 'بانتظار الاعتماد' }).status === 400, 'الرفض بكود 400');
ok(!!TP.block(Object.assign({ proof_url: URL }, PLAN), { status: 'بانتظار الاعتماد' }), 'إثبات بلا مكان توثيق → مرفوض');
ok(!TP.block(Object.assign({ proof_url: URL, proof_location: LOC }, PLAN), { status: 'بانتظار الاعتماد' }), 'إثبات + مكان توثيق + بند خطة → مسموح');
ok(!!TP.block(Object.assign({ proof_url: '   ' }, PLAN), { status: 'بانتظار الاعتماد' }), 'إثبات مسافات بس → مرفوض');
ok(!!TP.block({ proof_url: URL, proof_location: LOC }, { status: 'بانتظار الاعتماد' }), 'اعتماد من غير رقم بند ضمن خطة → مرفوض');

// تم التنفيذ — بانتظار التوثيق
ok(!!TP.block({}, { status: 'تم التنفيذ — بانتظار التوثيق' }), 'تم التنفيذ بلا إثبات → مرفوض');
ok(!!TP.block(Object.assign({ proof_url: URL }, PLAN), { status: 'تم التنفيذ — بانتظار التوثيق' }), 'تم التنفيذ بلا مكان توثيق → مرفوض');
const _fake = { db: { prepare: () => ({ get: () => ({ c: 1 }) }) } };
ok(!!TP.block(Object.assign({ proof_url: URL, proof_location: LOC }, PLAN), { status: 'تم التنفيذ — بانتظار التوثيق' }), 'تم التنفيذ بإثبات ومكان بس من غير دليل مسجل → مرفوض');
ok(!TP.block(Object.assign({ proof_url: URL, proof_location: LOC }, PLAN), { status: 'تم التنفيذ — بانتظار التوثيق' }, _fake), 'تم التنفيذ بإثبات ومكان ودليل مسجل → مسموح');

// قيد التنفيذ
ok(!!TP.block({}, { status: 'قيد التنفيذ' }), 'قيد التنفيذ بلا خطة → مرفوض');
ok(!!TP.block(Object.assign({ plan_steps: '  ' }, PLAN), { status: 'قيد التنفيذ' }), 'خطة مسافات بس → مرفوض');
ok(!TP.block(Object.assign({ plan_steps: '١) كذا ٢) كذا', assignee: 'elhadidi', assignee_type: 'human' }, PLAN), { status: 'قيد التنفيذ' }), 'قيد التنفيذ بخطة ومُكلَّف ورقم بند → مسموح');
ok(!TP.block({ plan_steps: 'خطة محفوظة', assignee: 'claude', assignee_type: 'agent', sheet_item_no: '811', auto_key: 'plan:811', ...F7 }, { status: 'قيد التنفيذ', plan_steps: null }), 'الخطة المحفوظة على المهمة تكفي');

// بوابة رقم البند ضمن خطة (قاعدة 2026-12-19) — الأربع حالات
ok(!!TP.block({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent' }, { status: 'قيد التنفيذ' }), 'بلا رقم بند → مرفوض');
ok(TP.block({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent' }, { status: 'قيد التنفيذ' }).message === 'مفيش تنفيذ لمهمة من غير رقم بند ضمن خطة', 'رسالة الرفض: مفيش تنفيذ لمهمة من غير رقم بند ضمن خطة');
ok(!!TP.block({ plan_steps: 'خطة', sheet_item_no: '812', auto_key: 'plan:812' }, { status: 'قيد التنفيذ' }), 'بلا مُكلَّف → مرفوض');
ok(!TP.block({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent', sheet_item_no: '813', auto_key: 'plan:813', ...F7 }, { status: 'قيد التنفيذ' }), 'رقم بند + مُكلَّف → مسموح');
ok(!!TP.block({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent', sheet_item_no: '814', auto_key: 'edit:/x#1' }, { status: 'قيد التنفيذ' }), 'رقم بند ومش بند خطة → مرفوض');
ok(!!TP.block({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent', auto_key: 'plan:815' }, { status: 'قيد التنفيذ' }), 'بند خطة بلا رقم → مرفوض');

// مراحل مش محكومة
ok(!TP.block({}, { status: 'جديدة' }), 'جديدة مش محكومة');
ok(!TP.block({}, { status: 'معتمد' }), 'معتمد مش محكومة');
ok(!TP.block({}, { title: 'تعديل عنوان' }), 'تعديل من غير تغيير حالة → مسموح');
ok(!!TP.block(Object.assign({ plan_steps: 'خطة' }, PLAN), { status: 'قيد التنفيذ' }), 'قيد التنفيذ بلا مُكلَّف → مرفوض');
ok(!!TP.block(Object.assign({ plan_steps: 'خطة', assignee: 'الواجهة', assignee_type: 'label' }, PLAN), { status: 'قيد التنفيذ' }), 'مُكلَّف «تسمية قسم» → مرفوض');
ok(!!TP.block(Object.assign({ plan_steps: 'خطة', assignee: '', assignee_type: 'human' }, PLAN), { status: 'قيد التنفيذ' }), 'نوع بشري بلا اسم → مرفوض');
ok(!TP.block(Object.assign({ plan_steps: 'خطة', assignee: 'elhadidi', assignee_type: 'human' }, PLAN), { status: 'قيد التنفيذ' }), 'مُكلَّف بشري → مسموح');
ok(!TP.block(Object.assign({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent' }, PLAN), { status: 'قيد التنفيذ' }), 'مُكلَّف وكيل → مسموح');
// الحقول السبعة: على التنفيذ بس — التعليق/التعديل بيعدي
ok(!!TP.block({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent', sheet_item_no: '830', auto_key: 'plan:830' }, { status: 'قيد التنفيذ' }), 'بدء بمهمة ناقصة الحقول السبعة → مرفوض');
ok(/ناقصة/.test(TP.block({ plan_steps: 'خطة', assignee: 'claude', assignee_type: 'agent', sheet_item_no: '831', auto_key: 'plan:831' }, { status: 'قيد التنفيذ' }).message), 'رسالة الرفض بتقول ناقصة كام حقل');
ok(!TP.block({}, { title: 'تعليق على مهمة ناقصة' }), 'تعليق على مهمة ناقصة (من غير تغيير حالة) → مسموح');
ok(!TP.block({ note: 'ملاحظة' }, { status: 'جديدة' }), 'ملاحظة على مهمة ناقصة → مسموح');
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
