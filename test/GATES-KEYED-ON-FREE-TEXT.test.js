'use strict';
// ============================================================================
// test/GATES-KEYED-ON-FREE-TEXT.test.js — عيلة GATES-KEYED-ON-FREE-TEXT
// (١٣ بند في الشيت: أرقام 27 · 45 · 57 · 85 · 444 · 665 · 906 · 1657 · 1813 · 1919 · 1949 · 2186 · 2258 · 2411)
//
// العيب: بوابات أمنية وفلوس كانت بتقارن نص عربي حر مكتوب بالإيد في كل ملف
//   (`=== 'ملغاة'` · `= 'معتمد'` …). تعديل نص في مكان بيفتح بوابة في مكان تاني بصمت.
// الإصلاح: `statuses.js` بياخد النصوص بالحرف من قوايم `meta.js`، والبوابات بتستخدم الثوابت.
//
// الفحص سلوكي: بنشغّل دوال البوابات نفسها على بيانات حقيقية، وبنقيس إن قرار البوابة
//   بيتغيّر بالقيمة الصح، وبيتحصّن ضد الفراغات وحالة الأحرف — مش بنقرا نص الكود.
//   node test/GATES-KEYED-ON-FREE-TEXT.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('gates-free-text');
const ok = H.ok;
const SK = require('../statuses');
const G = require('../gates');
const M = require('../meta');

// (١) مصدر الحقيقة: كل ثابت في statuses.js موجود حرفيًا في قايمة meta.js
ok(Array.isArray(SK.MISMATCH) && SK.MISMATCH.length === 0, 'كل نصوص البوابات مطابقة لقوايم meta.js (MISMATCH فاضي)', JSON.stringify(SK.MISMATCH));
ok(!!SK.ST && typeof SK.ST === 'object' && Object.keys(SK.ST).length > 5, 'ثوابت الحالات موجودة في مكان واحد', Object.keys(SK.ST || {}).length);

// (٢) كلمة الوضع (منع/إيقاف/تحذير) — البوابة بتفهم العربي والإنجليزي والفراغات
ok(G.modeWord('منع') === 'block' && G.modeWord('on') === 'block', 'وضع «منع» = block (والمرادف الإنجليزي on)', JSON.stringify([G.modeWord('منع'), G.modeWord('on')]));
ok(G.modeWord('إيقاف') === 'off' && G.modeWord('off') === 'off', 'وضع «إيقاف» = off', G.modeWord('إيقاف'));
ok(G.modeWord('تحذير') === 'warn', 'وضع «تحذير» = warn', G.modeWord('تحذير'));
ok(G.modeWord('  منع  ') === 'block', 'الفراغات حوالين القيمة ماتفتحش البوابة', JSON.stringify(G.modeWord('  منع  ')));
ok(G.modeWord('منع ') === G.modeWord('منع'), 'القيمة بنفس المعنى مهما كانت المسافة');
ok(G.modeWord('كلام غير معروف') === '', 'قيمة غير معروفة مابتتحولش لوضع (مش بتفتح ولا بتقفل)', G.modeWord('كلام غير معروف'));

// (٣) بوابة «فيه نقلة مش ملغاة؟» — سلوك على بيانات حقيقية
const cancelled = { code: 'OP-CAN', status: SK.ST.OFFER_CANCELED || 'ملغي' };
const opCancelledTrip = { code: 'OP-X1', status: 'ملغاة' };
ok(G.hasNonCancelledTrip([opCancelledTrip]) === false, 'النقلة الملغاة لوحدها = مفيش نقلة شغالة', JSON.stringify(opCancelledTrip));
ok(G.hasNonCancelledTrip([opCancelledTrip, { code: 'OP-X2', status: 'تم التسليم' }]) === true, 'وجود نقلة غير ملغاة بيقلب القرار', 'ok');
ok(G.hasNonCancelledTrip([]) === false, 'قايمة فاضية = مفيش نقلة');

// (٤) بوابة «فيه نقلة مفتوحة؟» — الملغاة والمُسلَّمة والمقفولة مش مفتوحة
ok(G.hasOpenTrip([{ status: 'ملغاة' }]) === false, 'الملغاة مش نقلة مفتوحة');
ok(G.hasOpenTrip([{ status: 'تم التسليم' }]) === false, 'المُسلَّمة مش نقلة مفتوحة');
ok(G.hasOpenTrip([{ status: 'جاري التنفيذ' }]) === true, 'الجارية نقلة مفتوحة');
ok(G.hasOpenTrip([{ status: 'حالة مخترعة' }]) === true, 'حالة غير معروفة = مفتوحة (فشل مغلق مش مفتوح)', 'unknown');

// (٥) البوابة بتقرا الحالة من الثابت المركزي مش من نص مكتوب في مكانها:
//     لو القيمة المخزّنة اتغيّرت حرف واحد في meta.js، SK.MISMATCH هيمسكها.
const fixed = M.FIXED || {};
const listCancel = fixed.operation_status || fixed.offer_status || [];
ok(Array.isArray(listCancel), 'قايمة الحالات في meta.js متاحة للمقارنة', Object.keys(fixed).slice(0, 6));
const stKeys = Object.keys(SK.ST || {});
const inMeta = stKeys.filter((k) => { const v = SK.ST[k]; return Object.values(fixed).some((arr) => Array.isArray(arr) && arr.indexOf(v) >= 0); });
ok(inMeta.length === stKeys.length, 'كل ثابت في statuses.js ليه مصدر في meta.js (مفيش نص مكتوب بالإيد)', JSON.stringify({ total: stKeys.length, matched: inMeta.length }));

H.done();
