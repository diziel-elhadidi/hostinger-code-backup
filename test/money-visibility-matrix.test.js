'use strict';
// test/money-visibility-matrix.test.js — 2026-12-28
// قاعدة اللي بيدفع فلوس هوا اللي يشوفها (محمد 282503566 / 282504693 / 282507354).
// حارسين:
//   1) سكان على meta.js: أي حقل money/pct من غير فئة mny = البناء يفشل.
//   2) مصفوفة الأدوار x الفئات: كل دور يشوف اللي يخصه بس — الفحص على الدالة المركزية مش على الواجهة.
// شغله: node test/money-visibility-matrix.test.js
const M = require('../meta');
const MV = require('../moneyvis');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const f = (entity, key) => (M.entities[entity].fields || []).find((x) => x.k === key);
const u = (role, extra) => Object.assign({ id: 1, role, employee: null }, extra || {});

let missing = [];
for (const [name, def] of Object.entries(M.entities)) {
  for (const fl of (def.fields || [])) {
    if (fl.t !== 'money' && fl.t !== 'pct') continue;
    if (!fl.mny || !MV.BY_CLASS[fl.mny]) missing.push(name + '.' + fl.k);
  }
}
ok(missing.length === 0, 'كل حقل مالي في meta.js له فئة mny معروفة', missing);

const CASES = [
  ['operations', 'c_rate', u('sales', { employee: 'EMP-1' }), { client: 'CD-1', sales_emp: 'EMP-1' }, true, 'المبيعات تشوف نولون عميلها'],
  ['operations', 'c_rate', u('sales', { employee: 'EMP-2' }), { client: 'CD-1' }, false, 'المبيعات ما تشوفش نولون عميل موظف تاني'],
  ['operations', 'c_rate', u('operations'), { client: 'CD-1' }, false, 'الأوبريشن ممنوع من نولون العميل'],
  ['operations', 'c_rate', u('accountant'), { client: 'CD-1' }, true, 'الحسابات تشوف نولون العميل'],
  ['operations', 'c_rate', u('hr'), { client: 'CD-1' }, false, 'HR ممنوع'],
  ['operations', 's_rate', u('operations'), { supplier: 'SP-1' }, true, 'الأوبريشن تشوف نولون المورد'],
  ['operations', 's_rate', u('sales', { employee: 'EMP-1' }), { supplier: 'SP-1' }, false, 'المبيعات ممنوعة من نولون المورد'],
  ['operations', 's_rate', u('accountant'), { supplier: 'SP-1' }, true, 'الحسابات تشوف ناولون العربية (قرار محمد 282541444)'],
  ['operations', 'margin', u('sales', { employee: 'EMP-1' }), { client: 'CD-1' }, false, 'هامش ديزل ممنوع على المبيعات'],
  ['operations', 'margin', u('accountant'), { client: 'CD-1' }, false, 'هامش ديزل مش للمحاسب العادي'],
  ['operations', 's_rate', u('sales', { employee: 'EMP-1' }), { supplier: 'SP-1' }, false, 'المبيعات ممنوعة من ناولون العربية'],
  ['operations', 'margin', u('fin_mgr'), { client: 'CD-1' }, true, 'المدير المالي يشوف الهامش'],
  ['operations', 'commission_amt', u('sales'), { client: 'CD-1' }, false, 'عمولة ديزل ممنوعة على المبيعات'],
  ['operations', 'cash', u('executive'), { client: 'CD-1' }, true, 'الإدارة التنفيذية تشوف الربح النقدي'],
  ['parties', 'balance', u('sales', { employee: 'EMP-1' }), { code: 'CD-1', sales_emp: 'EMP-1' }, false, 'رصيد الطرف مش للمبيعات'],
  ['parties', 'balance', u('accountant', { employee: 'EMP-A' }), { code: 'CD-1', acc_emp: 'EMP-A' }, true, 'المحاسب المسؤول يشوف رصيد طرفه'],
  ['parties', 'balance', u('accountant', { employee: 'EMP-B' }), { code: 'CD-1', acc_emp: 'EMP-A' }, false, 'محاسب تاني ما يشوفش رصيد طرف مش مسند له'],
  ['parties', 'balance', u('accountant', { employee: 'EMP-A' }), { code: 'CD-1' }, false, 'طرف مش مسند لأي محاسب = ما يشوفهوش'],
  ['parties', 'credit_limit', u('hr'), { code: 'CD-1' }, false, 'حد الائتمان مش لكل الموظفين'],
  ['expenses', 'amount', u('operations'), {}, false, 'مبلغ المصروف مش للأوبريشن'],
  ['expenses', 'amount', u('accountant'), {}, true, 'مبلغ المصروف للحسابات (منح صريح على الحقل)'],
  ['custody', 'amount', u('operations'), { party: 'SP-1' }, false, 'العهد مقفولة على الأوبريشن'],
  ['custody', 'amount', u('admin'), { party: 'SP-1' }, true, 'الإدارة تشوف العهد'],
  ['operations', 'c_rate', u('executive'), { client: 'CD-1' }, false, 'التنفيذي ممنوع من نولون العميل (not على الحقل)'],
  ['offers', 'det_rate_s', u('operations'), { supplier: 'SP-1' }, true, 'منح صريح على الحقل: الأوبريشن على سعر عطلة المورد'],
];
for (const [ent, key, user, row, want, why] of CASES) {
  const field = f(ent, key);
  ok(!!field, 'الحقل موجود: ' + ent + '.' + key);
  if (!field) continue;
  const got = MV.allowed(user, field, row, null);
  ok(got === want, why + ' [' + ent + '.' + key + ' / ' + user.role + ']', { got, want });
}
const anyField = f('operations', 'margin');
ok(MV.allowed(u('reviewer'), anyField, {}, null) === true, 'المراجع المستقل يقرأ الماليات (بند 380)');
ok(MV.allowed({ id: null }, anyField, {}, null) === true, 'وظايف النظام ما تتقفلش');
ok(MV.allowed(u('portal'), anyField, {}, null) === false, 'حساب بوابة ما يشوفش هامش ديزل');
ok(MV.allowed(u('agent'), anyField, {}, null) === false, 'حساب وكيل ما يشوفش هامش ديزل');

console.log('money-visibility-matrix: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
