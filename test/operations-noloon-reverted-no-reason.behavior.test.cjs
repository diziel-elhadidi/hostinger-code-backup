'use strict';
// ============================================================================
// OPERATIONS-NOLOON-REVERTED-NO-REASON — الأوبرشن مايشوفوش نولون العميل (c_rate)
//   قرار محمد ٢٦ ديسمبر ٧:١٥ م: الأوبرشن مايشوفوش السعر اللي العميل بيدفعه، الحسابات بس.
//   الكود الحالي بعد رجوع 2570ea8b. التيست بيفشل على 2570ea8b^ (نولون العميل كان متاح للأوبرشن).
// ============================================================================
const M = require('../meta');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const ops = M.entities.operations;
const fields = ops.fields || [];
const f = fields.find((x) => x.k === 'c_rate');
const PRICING = M.PRICING || [], FINANCE = M.FINANCE || [];
const canSeeFin = (role) => PRICING.includes(role) || FINANCE.includes(role);
const visible = (field, role) => !!(field && !((field.not || []).includes(role)) && (canSeeFin(role) || ((field.see || []).includes(role))));

ok(!!f, 'حقل نولون العميل (c_rate) موجود على الرحلة');
ok(visible(f, 'operations') === false, 'الأوبرشن مايشوفوش نولون العميل', f && { see: f.see, not: f.not });
ok(!!f && !(f.see || []).includes('operations'), 'الأوبرشن مش مكتوبين في see بتاع الحقل', f && f.see);
ok(visible(f, 'accountant') === true, 'الحسابات لسه شايفين نولون العميل');
ok(visible(f, 'admin') === true, 'الأدمن لسه شايف نولون العميل');

// المنع محصور في نولون العميل: أسعار المورد لسه متاحة للأوبرشن
const sRate = fields.find((x) => x.k === 's_rate');
ok(!!sRate && visible(sRate, 'operations') === true, 'الأوبرشن لسه شايف سعر المورد (المنع محصور في نولون العميل)', sRate && sRate.see);

console.log(`\n${pass}/${pass + fail}`);
if (fail) process.exitCode = 1;
