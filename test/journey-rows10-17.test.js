'use strict';
// ============================================================================
// الرحلة التجريبية — دفعة ب: صفوف ١٠–١٧ (الصلاحيات)
//   في الصلاحيات: الرفض = نجاح. القبول = فشل.
//   node test/journey-rows10-17.test.js
// ============================================================================
const PR = require('../partyroles');
const MR = require('../moneyroles');
const IT = require('../itperms');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };
const no = (v) => v !== true;   // مش مسموح

const M = PR.MATRIX || {};
const P = (role, cap) => (M[role] || {})[cap];

// ---------- صف ١٠: عميل ----------
ok(no(P('client', 'finance_read')), '١٠) العميل ممنوع من البيانات المالية/الهوامش', String(P('client', 'finance_read')));
ok(no(P('client', 'accountant')), '١٠) العميل ممنوع من شاشة المحاسبة', String(P('client', 'accountant')));
ok(no(P('client', 'approve_shipment')), '١٠) العميل ممنوع من اعتماد الشحنة/المستند', String(P('client', 'approve_shipment')));
ok(P('client', 'request') === true, '١٠) وفي نفس الوقت مسموح له يطلب (الصلاحية مش مقفولة عليه بالكل)', String(P('client', 'request')));

// ---------- صف ١١: سواق ----------
ok(no(P('driver', 'quote')), '١١) السواق ممنوع من التسعير', String(P('driver', 'quote')));
ok(no(P('driver', 'approve_shipment')), '١١) السواق ممنوع من الاعتماد', String(P('driver', 'approve_shipment')));
ok(no(P('driver', 'finance_read')), '١١) السواق ممنوع من البيانات المالية', String(P('driver', 'finance_read')));
ok(P('driver', 'map') === true, '١١) ومسموح له بالخريطة/النقلة (شغله)', String(P('driver', 'map')));

// ---------- صفوف ١٢ · ١٣ · ١٤: ملاحظات مقيسة (مش أحكام) ----------
// اللي في الشيت بيتكلم عن «بيانات عميل تاني» و«شاشة فواتير» — دي حدود بيانات على المسارات،
// مش أعلام في مصفوفة الصلاحيات. اللي تحت قياس للأعلام فقط، والحكم النهائي محتاج تيست على المسار.
console.log('OBS ١٢ مالك: accountant=' + P('owner', 'accountant') + ' finance_read=' + P('owner', 'finance_read'));
console.log('OBS ١٣ وكيل: accountant=' + P('agent', 'accountant') + ' · APPROVE فيه وكيل؟ ' + MR.APPROVE.includes('agent'));
console.log('OBS ١٤ مورد: accountant=' + P('supplier', 'accountant') + ' finance_read=' + P('supplier', 'finance_read'));
ok(!MR.APPROVE.includes('agent'), '١٣) الوكيل مش من أدوار اعتماد الفلوس', MR.APPROVE.join(','));

// ---------- صف ١٥: موظف ----------
ok(IT.isOwner({ role: 'sales' }) !== true, '١٥) الموظف مش مالك ⇒ مش من حذف المستخدمين', String(IT.isOwner({ role: 'sales' })));
ok(Array.isArray(IT.OWNER_ONLY) && IT.OWNER_ONLY.length > 0, '١٥) فيه قايمة أفعال للمالك بس', (IT.OWNER_ONLY || []).join(','));
ok(!(IT.OWNER_ONLY || []).includes('read'), '١٥) القراءة مش من الأفعال المقفولة على المالك', (IT.OWNER_ONLY || []).join(','));

// ---------- صف ١٦: محاسب ----------
ok(!MR.PRICING.includes('accountant'), '١٦) المحاسب مش من أدوار التسعير (بيعدّل بيانات نقل؟)', MR.PRICING.join(','));
ok(!MR.APPROVE.includes('accountant'), '١٦) اعتماد الدفعة مش مفتوح للمحاسب من غير صلاحية', MR.APPROVE.join(','));
ok(MR.FINANCE.includes('accountant') === true, '١٦) لكن شغله المالي متاح له', MR.FINANCE.join(','));

// ---------- صف ١٧: أدمن ----------
ok(MR.APPROVE.includes('admin') === true, '١٧) الأدمن من أدوار الاعتماد (الحدود مطبقة بالتسجيل)', MR.APPROVE.join(','));
ok(MR.PRICING.includes('admin') === true, '١٧) الأدمن من أدوار التسعير', MR.PRICING.join(','));
console.log('OBS ١٧ أدمن: isOwner=' + IT.isOwner({ role: 'admin' }) + ' · adminOwnerReady=' + JSON.stringify(IT.adminOwnerReady && IT.adminOwnerReady({ role: 'admin' })).slice(0, 80));

console.log(fails ? '\nFAILED batch-b — ' + fails + '/' + checks : '\nOK batch-b — ' + checks + '/' + checks + ' فحص: كل دور مرفوض عن اللي مش من حقه');
process.exit(fails ? 1 : 0);
