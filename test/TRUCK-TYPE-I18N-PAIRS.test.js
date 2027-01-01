'use strict';
// ============================================================================
// test/TRUCK-TYPE-I18N-PAIRS.test.js — كل نوع شاحنة له عربي وإنجليزي، ومفيش خلط
// (١ يناير ٢٠٢٧ — قرار main: «جرار» كان بيطلع عربي وسط واجهة إنجليزية، و«trailer» كود خام)
//
// القواعد:
//   ١) كل كود في typecode.LABELS له اسم إنجليزي (مفيش عنصر بلا en)
//   ٢) الاسم الإنجليزي مافيهوش حرف عربي — ولا الاسم العربي فيه حروف لاتينية كود
//   ٣) قايمة العميل (typecode − الممنوع) كلها أزواج كاملة
//   ٤) الزوجين اللي اتقالوا بالاسم: جرار ⇒ Tractor unit · تريلا ⇒ Trailer
// التشغيل: node test/TRUCK-TYPE-I18N-PAIRS.test.js
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const AR = /[\u0600-\u06FF]/, LAT = /[A-Za-z]/;

const TC = require('../typecode');
const TT = require('../trucktype');
const CTT = require('../clienttrucktypes');

const codes = Object.keys(TC.LABELS);
ok(codes.length >= 19, '١) أكواد الأنواع اتقرأت', codes.length);

const missing = codes.filter((c) => !TC.LABELS_EN[c] || !String(TC.LABELS_EN[c]).trim());
ok(missing.length === 0, '٢) كل كود له اسم إنجليزي', missing);

const arInEn = codes.filter((c) => AR.test(String(TC.LABELS_EN[c] || '')));
ok(arInEn.length === 0, '٣) الاسم الإنجليزي مافيهوش حرف عربي', arInEn.map((c) => [c, TC.LABELS_EN[c]]));

const same = codes.filter((c) => String(TC.LABELS_EN[c]) === String(TC.LABELS[c]));
ok(same.length === 0, '٤) الإنجليزي مش نسخة من العربي', same);

ok(TC.LABELS_EN.jarar === 'Tractor unit', '٥) جرار ⇒ Tractor unit', TC.LABELS_EN.jarar);
ok(TC.LABELS_EN.trailer === 'Trailer', '٦) تريلا ⇒ Trailer', TC.LABELS_EN.trailer);

// قايمة العميل = اللي السيرفر بيقبلها فعلاً بعد تنقية الممنوع
const clientList = CTT.clientTruckTypes(TT.allowedLabels());
const pairs = TC.pairs(clientList);
ok(pairs.length === clientList.length && pairs.length > 0, '٧) أزواج قايمة العميل اتولدت', [pairs.length, clientList.length]);
const incomplete = pairs.filter((p) => !p.ar || !p.en);
ok(incomplete.length === 0, '٨) كل عنصر في قايمة العميل له عربي وإنجليزي', incomplete);
const mixedEn = pairs.filter((p) => AR.test(String(p.en || '')));
ok(mixedEn.length === 0, '٩) عرض القايمة بالإنجليزي مافيهوش حرف عربي', mixedEn.map((p) => p.en));
const rawCode = pairs.filter((p) => !p.code);
ok(rawCode.length === 0, '١٠) مفيش عنصر في القايمة كوده مش معروف (يعني نص خام زي trailer)', rawCode.map((p) => p.ar));

console.log('\nTRUCK-TYPE-I18N-PAIRS: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
