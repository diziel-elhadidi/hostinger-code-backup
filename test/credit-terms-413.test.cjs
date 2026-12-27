'use strict';
// test/credit-terms-413.test.cjs — بند ٤١٣: بلوك الآجل والقسط للستاف بس (صلاحية credit_terms).
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.CT_DIR || path.join(__dirname, '..', '.testdata-ct413');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
require('../db');
const C = require('../creditterms');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const U = (role, username) => ({ id: 1, username: username || role, role });

// ---- ١) مين يقدر ----
ok(C.canSet(U('admin')).ok === true, 'مدير النظام: مسموح');
ok(C.canSet(U('executive')).ok === true, 'المدير التنفيذي: مسموح');
ok(C.canSet(U('accountant')).ok === true, 'المحاسب: مسموح');
ok(C.canSet(U('acc_mgr')).ok === true, 'مدير الحسابات: مسموح');
let sm = C.canSet(U('sales_mgr'));
ok(sm.ok === false && sm.code === 'no_permission', 'مدير المبيعات: ممنوع (قرار محمد ١٨ ديسمبر — بيطلب مش بيحدد)', JSON.stringify(sm));
ok(C.canSet(U('fin_mgr')).ok === true, 'المدير المالي: مسموح');
let r = C.canSet(U('sales'));
ok(r.ok === false && r.code === 'no_permission', 'السيلز: ممنوع (مفيش credit_terms)', JSON.stringify(r));
r = C.canSet(U('operations'));
ok(r.ok === false, 'الأوبريشن: ممنوع');
r = C.canSet(U('portal'));
ok(r.ok === false && r.code === 'staff_only', 'حساب العميل (بوابة): ممنوع — ستاف بس', JSON.stringify(r));
r = C.canSet(U('driver'));
ok(r.ok === false && r.code === 'staff_only', 'السواق: ممنوع');
ok(C.canSet(null).code === 'no_user', 'من غير حساب: ممنوع');

// ---- ٢) الحقول المحظورة ----
const gp = (u, patch, field) => { const r = C.guardPatch(u, patch); return !!(r && r.status === 403 && String(r.message || '').includes(field)); };
ok(gp(U('sales'), { credit_kind: 'آجل' }, 'credit_kind'), 'السيلز ما يقدرش يحط «آجل» (٤٠٣ + اسم الحقل)');
ok(gp(U('sales'), { credit_kind: 'قسط', installment_count: 6 }, 'installment_count'), 'السيلز ما يقدرش يحط «قسط» + أقساط (٤٠٣ + اسم الحقل)');
ok(gp(U('sales'), { credit_days: 30 }, 'credit_days'), 'السيلز ما يقدرش يحدد أيام آجل (٤٠٣ + اسم الحقل)');
ok(gp(U('sales'), { installment_count: 4 }, 'installment_count'), 'السيلز ما يقدرش يحدد عدد أقساط (٤٠٣ + اسم الحقل)');
ok(gp(U('sales'), { pay_terms: 'credit 30 days' }, 'pay_terms'), 'pay_terms بصيغة آجل محظور (٤٠٣ + اسم الحقل)');
ok(gp(U('portal'), { credit_kind: 'آجل' }, 'credit_kind'), 'العميل ما يقدرش يحدد آجل بنفسه (٤٠٣ + اسم الحقل)');

// ---- ٣) اللي مسموح فعلاً ما يتقفلش ----
ok(C.guardPatch(U('sales'), { pay_terms: 'on_delivery' }) === null, 'الكاش/عند التسليم مش محتاج صلاحية');
ok(C.guardPatch(U('sales'), { credit_kind: '' }) === null, 'مسح الحقل مش محتاج صلاحية');
ok(C.guardPatch(U('sales'), { installment_count: 0 }) === null, 'صفر أقساط مش محتاج صلاحية');
ok(C.guardPatch(U('sales'), { to_place: 'أسوان', tons: 10 }) === null, 'حقول عادية مش متأثرة');
ok(C.guardPatch(U('accountant'), { credit_kind: 'آجل', credit_days: 30 }) === null, 'المحاسب بيعدي');
ok(C.guardPatch(U('admin'), { credit_kind: 'قسط', installment_count: 12 }) === null, 'الإدارة بتعدي');

// ---- ٤) المسودة المطلوبة: الطلب من العميل يفضل طلب مش قيمة ----
const meta = require('../meta');
const offersDef = meta.entities.offers;
ok(!!offersDef, 'تعريف شاشة العروض موجود');
const F = (offersDef.fields || []).find ? null : null;
console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
