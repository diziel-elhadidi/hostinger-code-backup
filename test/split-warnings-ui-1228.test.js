'use strict';
// ============================================================================
// test/split-warnings-ui-1228.test.js — SPLIT-WARNINGS-UI (٢٨ ديسمبر ٢٠٢٦)
// التحذيرات في رد `GET /api/trip-split/:code` كانت بتتحسب وتتسجل ومحدش بيشوفها.
// المطلوب: تتعرض قبل زرار الاتفاق، عربي + إنجليزي من نفس العنصر، **ومايمنعش** الاتفاق،
// ومصفوفة فاضية = مفيش أي حاجة ظاهرة.
//   node test/split-warnings-ui-1228.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SW = require('../public/splitwarn-ui.js');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// ---- ١) المصفوفة الفاضية: مفيش حاجة تتعرض ----
ok(SW.render([]).length === 0, 'مصفوفة فاضية ⇒ مفيش عناصر عرض', SW.render([]));
ok(SW.render(null).length === 0 && SW.render(undefined).length === 0, 'null/undefined ⇒ مفيش عناصر');
ok(SW.has([]) === false, 'has([]) = false');
ok(SW.block(null, []) === null, 'الكتلة نفسها null ⇒ الشاشة ماتحطش حاجة أصلًا');
ok(SW.block(null, null) === null, 'كتلة على null ⇒ null');

// ---- ٢) عنصر واحد: النص العربي والإنجليزي مع بعض + تفاصيل الأرقام ----
const w1 = {
  code: 'DIESEL_BELOW_MIN', message: 'نصيب ديزل أقل من الحد الأدنى',
  message_en: 'Diesel share is below the minimum', price: 10000, min_pct: 8,
  min_amount: 800, dizel_take: 500, shortfall: 300, by: 'system',
};
const one = SW.render([w1]);
ok(one.length === 1, 'عنصر واحد ⇒ عنصر عرض واحد', one.length);
ok(one[0].code === 'DIESEL_BELOW_MIN', 'الكود محفوظ', one[0].code);
ok(one[0].text.indexOf('نصيب ديزل أقل') >= 0 && one[0].text.indexOf('Diesel share is below') >= 0, 'العربي والإنجليزي في نفس النص', one[0].text);
ok(/800/.test(one[0].details) && /500/.test(one[0].details) && /300/.test(one[0].details), 'التفاصيل فيها الحد الأدنى ونصيب ديزل والنقص', one[0].details);
ok(/8%/.test(one[0].details), 'النسبة الدنيا ظاهرة', one[0].details);
ok(one[0].blocking === false, 'التحذير مش مانع (blocking=false)', one[0].blocking);
ok(one[0].border === SW.STYLE.DIESEL_BELOW_MIN.bd && one[0].bg === SW.STYLE.DIESEL_BELOW_MIN.bg, 'اللون حسب الكود');

// ---- ٣) أكتر من عنصر + كود مش معروف ----
const two = SW.render([w1, { code: 'BELOW_SUPPLIER', message: 'سعر العربية أعلى', message_en: 'Truck price above supplier' }]);
ok(two.length === 2, 'عنصرين ⇒ عنصرين', two.length);
ok(SW.codes([w1, { code: 'BELOW_SUPPLIER' }]).join(',') === 'DIESEL_BELOW_MIN,BELOW_SUPPLIER', 'الترتيب والكودات محفوظة');
const unknown = SW.render([{ code: 'SOMETHING_NEW', message: 'جديد', message_en: 'New' }]);
ok(unknown.length === 1 && unknown[0].border === SW.STYLE._default.bd, 'كود مش معروف ⇒ ستايل افتراضي (مش بيختفي)', unknown[0]);
ok(SW.render([{ message: 'بلا كود' }]).length === 0, 'عنصر بلا كود بيتجاهل (مفيش عرض بلا معنى)');

// ---- ٤) عنصر DOM حقيقي بالـh ----
const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.filter(Boolean) });
const node = SW.node(h, one[0]);
ok(!!node && node.tag === 'div' && node.attrs['data-code'] === 'DIESEL_BELOW_MIN', 'العنصر بيتعمل بـh وبكود واضح', node && node.attrs);
ok(!!node && /نصيب ديزل أقل/.test(JSON.stringify(node.kids)), 'النص جوّه العنصر');
const blk = SW.block(h, [w1, w1]);
ok(!!blk && Array.isArray(blk.kids[0]) && blk.kids[0].length === 2, 'الكتلة فيها عنصرين', blk && JSON.stringify(blk.kids).slice(0,80));

// ---- ٥) الشاشة: التحذير قبل الاتفاق ومابيمنعش ----
const APP = R('public/app.js'), HTML = R('public/index.html');
ok(/async function splitWarnText\(code\)/.test(APP), 'app.js فيه splitWarnText');
ok(/api\('trip-split\/' \+ encodeURIComponent\(code\)\)/.test(APP), 'بيقرا من GET /api/trip-split/:code');
ok(/window\.dzSplitWarn\.render\(r && r\.warnings\)/.test(APP), 'بيستخدم عنصر العرض من نفس الملف (مفيش نسخة تانية من المنطق)');
const iW = APP.indexOf('const _warns = await splitWarnText(');
const iA = APP.indexOf("await api('offers/' + encodeURIComponent(r.code), { method: 'PUT', body })");
ok(iW > 0 && iA > iW, 'التحذير بيتقرا قبل تنفيذ الاتفاق (PUT) — مش بعده', { iW, iA });
ok(/التحذير معلومة — تقدر تكمّل الاتفاق/.test(APP), 'النص بيقول صريح إنه معلومة مش مانع');
ok(APP.indexOf('+ _wTxt)') > 0 && APP.indexOf('_wTxt') > APP.indexOf('splitWarnText'), 'التحذير بيدخل في نفس تأكيد الاتفاق (قبل ما يتحول)');
ok(HTML.indexOf('/splitwarn-ui.js') > 0, 'index.html بيحمّل splitwarn-ui.js');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
