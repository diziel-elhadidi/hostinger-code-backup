'use strict';
// test/staff-routes-404.test.js — STAFF-ROUTES-404
//
// البند: «٦ هاشات في مسار الموظف بتطلع 404 على برود».
// العيب: قايمة الموظف فيها مفاتيح مالهاش معالج في route()، فبتقع على آخر سطر
// «الصفحة غير موجودة». منها شاشات ليها صفحة مستقلة (التحقق/سجل التعديلات/انحراف
// الأسعار/شاشة المدير) ومنها شاشات محتاجة صلاحية (العملاء/الملاك) — والاتنين
// بيتقال عنهم «الصفحة غير موجودة»، وده بيدّي انطباع إن النظام بايظ.
//
// الإصلاح: جدول EXT_SCREENS + screenVerdict() — تحويل للصفحة المستقلة، وبطاقة
// «مش عندك صلاحية» للشاشة المعروفة، و«الصفحة غير موجودة» للهاش المجهول بس.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) البلوك موجود ومقروء
const m = SRC.match(/\/\*DZ-STAFF-ROUTES-START\*\/([\s\S]*?)\/\*DZ-STAFF-ROUTES-END\*\//);
ok(!!m, '١) بلوك مسارات الموظف موجود في app.js');
if (!m) { console.log('FAIL ' + fail); process.exit(1); }

// ٢) نفّذ البلوك ببيانات القايمة الحقيقية المكافئة
const NAV = [['dashboard', 'لوحة التحكم'], ['clients', 'العملاء'], ['suppliers', 'الملاك والوكلاء'], ['custody', 'سجل العُهد']];
const ADMIN_NAV = [['changelog', 'سجل التعديلات'], ['mgrdesk', 'شاشة المدير']];
const NAV_GROUPS = [['', ['dashboard', 'clients']], ['الحسابات', ['custody', 'price-policy', 'twofaadmin']]];
const PARTY_VIEWS = { clients: {}, suppliers: {} };
const factory = new Function('NAV', 'ADMIN_NAV', 'NAV_GROUPS', 'PARTY_VIEWS', m[1] + '\nreturn { EXT_SCREENS, screenList, screenVerdict };');
const R = factory(NAV, ADMIN_NAV, NAV_GROUPS, PARTY_VIEWS);

// ٣) الستة اللي كانوا بيقعوا 404 بقى لكل واحد نتيجة صح
const six = ['changelog', 'price-policy', 'mgrdesk', 'twofaadmin', 'clients', 'suppliers'];
for (const k of six) {
  const v = R.screenVerdict(k);
  ok(v !== '404', '٢) ' + k + ' مابقاش «صفحة غير موجودة»', v);
}
ok(R.screenVerdict('changelog') === 'redirect' && R.EXT_SCREENS.changelog === '/changelog.html', '٣) سجل التعديلات بيحوّل لصفحته', R.EXT_SCREENS.changelog);
ok(R.screenVerdict('price-policy') === 'redirect' && R.EXT_SCREENS['price-policy'] === '/price-policy.html', '٤) انحراف الأسعار بيحوّل لصفحته', R.EXT_SCREENS['price-policy']);
ok(R.screenVerdict('mgrdesk') === 'redirect' && R.EXT_SCREENS.mgrdesk === '/private/manager/index.html', '٥) شاشة المدير بتحوّل لصفحتها', R.EXT_SCREENS.mgrdesk);
ok(R.screenVerdict('twofaadmin') === 'redirect' && R.EXT_SCREENS.twofaadmin === '/twofa.html', '٦) إدارة التحقق بتحوّل لصفحتها', R.EXT_SCREENS.twofaadmin);
ok(R.screenVerdict('clients') === 'perm', '٧) العملاء: بطاقة صلاحية مش 404', R.screenVerdict('clients'));
ok(R.screenVerdict('suppliers') === 'perm', '٨) الملاك والوكلاء: بطاقة صلاحية مش 404', R.screenVerdict('suppliers'));

// ٤) الهاش المجهول لسه بيقول صفحة غير موجودة (مابقاش يخفي هاش غلط)
ok(R.screenVerdict('zzz-not-a-screen') === '404', '٩) الهاش المجهول لسه 404', R.screenVerdict('zzz-not-a-screen'));

// ٥) الراوتر بيستخدم الاتنين فعلاً
const ri = SRC.search(/^async function route\(/m);
const routeSrc = ri < 0 ? '' : SRC.slice(ri, ri + 300000);
ok(/if \(EXT_SCREENS\[k\]\) \{ location\.replace\(EXT_SCREENS\[k\]\); return; \}/.test(routeSrc), '١٠) route() بيحوّل الهاش الخارجي');
ok(/screenVerdict\(k, screenList\(\)\)/.test(routeSrc), '١١) route() بيستخدم screenVerdict قبل رسالة 404');
ok(/الصفحة غير موجودة/.test(routeSrc), '١٢) رسالة «الصفحة غير موجودة» لسه موجودة للمجهول');
ok(/function noPermCard\(k\)/.test(SRC), '١٣) بطاقة الصلاحية بقت دالة واحدة مش نسخة مكررة');

if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 13/13');
