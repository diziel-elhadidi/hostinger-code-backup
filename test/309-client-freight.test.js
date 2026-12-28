'use strict';
// ============================================================================
// test/309-client-freight.test.js — UJ-TRUCK-04: نولون العميل على الرحلة
//   2026-12-28: التست القديم كان بيعيد تعريف canSeeFin محليًا، فكان بيعدّي على نسخة
//   مختلفة من السيرفر. بقى بيستدعي moneyvis.allowed — نفس الدالة اللي السيرفر بيستخدمها.
//   node test/309-client-freight.test.js
// ============================================================================
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const M = require('../meta');
const MV = require('../moneyvis');
const ops = M.entities.operations;
const f = (k) => (ops.fields || []).find((x) => x.k === k);
const u = (role, extra) => Object.assign({ id: 1, role, employee: null }, extra || {});
const ROW = { client: 'CD-1', sales_emp: 'EMP-1' };

// ١) الحقل موجود على الرحلة ومالي وله فئة
const cRate = f('c_rate');
ok(!!cRate, 'حقل نولون العميل (c_rate) موجود على الرحلة');
ok(!!cRate && cRate.t === 'money', 'الحقل مالي');
ok(!!cRate && cRate.mny === 'client', 'الحقل مصنّف client', cRate && cRate.mny);

// ٢) قرار محمد ٢٤ ديسمبر ٢٠٢٦ (244832273): نولون العميل للأدمن والمبيعات والحسابات، ممنوع على الأوبريشن والتنفيذي.
ok(MV.allowed(u('admin'), cRate, ROW, null) === true, 'نولون العميل بيظهر للأدمن');
ok(MV.allowed(u('sales', { employee: 'EMP-1' }), cRate, ROW, null) === true, 'نولون العميل بيظهر للمبيعات على عميلها');
ok(MV.allowed(u('sales', { employee: 'EMP-9' }), cRate, ROW, null) === false, 'المبيعات ما تشوفش نولون عميل موظف تاني');
ok(MV.allowed(u('accountant'), cRate, ROW, null) === true, 'نولون العميل بيظهر للحسابات');
ok(MV.allowed(u('operations'), cRate, ROW, null) === false, 'نولون العميل ممنوع على الأوبريشن');
ok(MV.allowed(u('executive'), cRate, ROW, null) === false, 'نولون العميل ممنوع على التنفيذي (not على الحقل)');

// ٣) المنع محصور في نولون العميل: باقي حقول العميل المالية زي ما هي، وأسعار المورد متلمستش
const shared = f('c_overnight');
ok(!!shared && !(shared.not || []).length, 'باقي حقول العميل المالية زي ما هي', shared && shared.not);
ok(MV.allowed(u('executive'), shared, ROW, null) === true, 'الإدارة التنفيذية لسه شايفة بياتات العميل');
const sRate = f('s_rate');
ok(!!sRate && sRate.mny === 'supplier', 'سعر المورد مصنّف supplier', sRate && sRate.mny);
ok(MV.allowed(u('operations'), sRate, { supplier: 'SP-1' }, null) === true, 'الأوبريشن لسه شايف سعر المورد (قرار ٢٤ ديسمبر)');
ok(MV.allowed(u('sales', { employee: 'EMP-1' }), sRate, { supplier: 'SP-1' }, null) === false, 'المبيعات ممنوعة من سعر المورد');

// ٤) التعديل زي ما هو: مدير النظام والمالية بس
const editableFor = (r) => !cRate.computed && !cRate.auto && (cRate.edit || ops.editDefault || ops.update || []).includes(r);
ok(editableFor('operations') === false, 'الأوبريشن ما بيعدّلوش (قراءة فقط)');
ok(editableFor('executive') === false, 'الإدارة التنفيذية ما بتعدّلش النولون');
// تعديل النولون للمدير المالي مغطى في تست الصلاحيات؛ هنا نطاق الرؤية بس.

console.log(fail ? ('FAILED ' + fail + ' / ' + (pass + fail)) : ('OK ' + pass + ' assertions'));
process.exit(fail ? 1 : 0);
