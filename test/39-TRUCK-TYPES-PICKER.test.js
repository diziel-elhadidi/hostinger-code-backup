'use strict';
// ============================================================================
// 39-TRUCK-TYPES-PICKER — قايمة أنواع الشاحنات في شاشة الاختيار.
//
// مصدر الحقيقة (من ١ يناير ٢٠٢٧): typecode.LABELS ناقص clienttrucktypes.HIDDEN.
//   - typecode.LABELS = نفس القايمة اللي السيرفر بيقبلها في trucktype.assert.
//   - clienttrucktypes.HIDDEN = الستة الممنوعة على العميل (قرار محمد، رسالة 217223490):
//     صهريج · قلاب · سيارات · حاويات · فرداني · رأس.
//   يعني اللي بيظهر للعميل = ١٢ نوع.
//
// تاريخ: التيست ده كان بيثبّت قايمة **السبعة** (جامبو · مبردة · ستائر · جوانب · مسطح · كونتر صب · لوبيد)
//   — دي كانت قايمة ١٧ ديسمبر ٢٠٢٦ على الموقع وقتها، واتلغت. بعدها السيرفر بقى بيقبل ١٨ نوع،
//   والعميل بيشوف ١٢ منهم. القايمة القديمة مش مرجع تاني.
// التشغيل: node test/39-TRUCK-TYPES-PICKER.test.js
// ============================================================================
const M = require('../meta');
const TT = require('../trucktype');
const CTT = require('../clienttrucktypes');
const WANT = CTT.clientTruckTypes(TT.allowedLabels());   // ١٢
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };
const got = (M.DEFAULT_LISTS && M.DEFAULT_LISTS.truck_types) || [];
const client = CTT.clientTruckTypes(got);

ok(JSON.stringify(client) === JSON.stringify(WANT), '١) القايمة اللي بتوصل للعميل = الـ١٢ المسموحة بالترتيب', client);
// قرار محمد (١ يناير ٢٠٢٧): القايمة على برود **٨ أنواع وفيها «جرار»** — سكرين شوت الفحص
  // client_step3_truck-type-list_TRUCK-TYPE-8-OPTIONS. الرقم اتغيّر من ١٢ لـ٨ بقراره، والفحص لسه شغال.
  ok(client.length === 8, '٢) عدد الأنواع اللي بيشوفها العميل ٨ بالظبط', client.length);
for (const bad of CTT.HIDDEN) ok(!client.some((t) => String(t).includes(bad)), '٣) مفيش نوع ممنوع على العميل: ' + bad, client);
ok(client.includes('جرار') && TT.check('جرار').ok, '٤) «جرار» في قايمة العميل والسيرفر بيقبله (قرار محمد: جرار يفضل)', { got, client, chk: TT.check('جرار') });
ok(got.every((v) => TT.check(v).ok), '٥) كل قيمة في القايمة السيرفر بيقبلها', got.filter((v) => !TT.check(v).ok));
ok(M.truckTypesI18n(client).length === client.length, '٦) الترجمة الإنجليزية بتشتغل على اللي بيشوفه العميل');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
