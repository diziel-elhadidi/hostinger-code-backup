'use strict';
// ============================================================================
// تعديلات شاشة إنشاء الطلب (١٩ ديسمبر ٢٠٢٦) — الجزء السيرفري اللي التطبيق بيقراه.
// الشاشة نفسها (الخطوات العشرة) تطبيق Flutter مبني في public/app/client/main.dart.js،
// فاللي بيتغيّر هنا هو القوايم اللي التطبيق بيقراها من /api/meta + قوايم /api/public.
//   node test/order-1219.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const M = require('../meta');
const L = M.DEFAULT_LISTS;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ١) نوع النقلة: محلي/دولي بس، ونوع البضاعة فيه حاويات ومعدات (نفس القايمة للمحلي والدولي)
ok(eq(L.trip_types, ['نقل محلي', 'نقل دولي']), 'trip_types = محلي/دولي بس', JSON.stringify(L.trip_types));
ok(eq(L.cargo_kinds, ['مبرد', 'مجمد', 'جاف', 'حاويات', 'معدات']), 'cargo_kinds = مبرد/مجمد/جاف/حاويات/معدات', JSON.stringify(L.cargo_kinds));
ok(!L.trip_types.includes('نقل حاويات') && !L.trip_types.includes('نقل متعدد'), 'الحاويات والمتعدد اتشالوا من أنواع النقلة');

// ٤) الكمية للشاحنة الواحدة ووحدة الحساب يوم/شهر
ok(eq(L.qty_units, ['يوم', 'شهر']), 'qty_units = يوم/شهر', JSON.stringify(L.qty_units));

// الترجمات (i18n.js بتبني <name>_i18n للتطبيقات)
const I = R('i18n.js');
ok(/'حاويات': \['CONTAINERS'/.test(I), 'i18n.js فيه كود وترجمة لـ«حاويات»');
ok(/'معدات': \['EQUIPMENT'/.test(I), 'i18n.js فيه كود وترجمة لـ«معدات»');
ok(/'يوم': \['DAY'/.test(I) && /'شهر': \['MONTH'/.test(I), 'i18n.js فيه كود وترجمة لـيوم/شهر');
// TEST-EDIT-CITES-DECISION (221739224 بند 4): التيست كان بيقيس السطح الغلط.
// public/i18n-en.js ملف مولّد من i18n/catalog.json، وwebBuild() بتستثني src==='enum' صريح
// (scripts/i18n-build.js:153) — فترجمة نوع البضاعة مبتوصلش للملف ده بالتصميم.
// القرار (019b5efe) عايش في i18n.js (خريطة النوع) وفي i18n/catalog.json كـenum — وده اللي بنقيسه.
const CAT = R('i18n/catalog.json');
ok(/"ar": "معدات"/.test(CAT) && /"en": "Heavy equipment"/.test(CAT), 'i18n/catalog.json فيه ترجمة «معدات» (enum)');

// الفولباك في فورم الطلب على الداشبورد لازم يبقى محلي/دولي بس
for (const f of ['app.js', 'public/app.js']) {
  // app.js (الجذر) اتشال من الريبو في 0fc8d57f — غيابه مش فشل، الفحص بيتخطاه
  if (!fs.existsSync(path.join(ROOT, f))) continue;
  const s = R(f);
  ok(/: \['نقل محلي','نقل دولي'\]\)/.test(s) && !/: \['نقل محلي','نقل دولي','نقل متعدد','نقل حاويات'\]\)/.test(s), f + ': فولباك نوع النقلة محلي/دولي بس');
}

// وصف حقل offers.trip_type مبقاش بيعلن متعدد/حاويات
ok(!/hint:'نقل محلي \/ نقل دولي \/ نقل متعدد/.test(R('meta.js')), 'وصف حقل trip_type اتحدّث');

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
