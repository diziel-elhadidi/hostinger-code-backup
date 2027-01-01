'use strict';
// ── سبب إعادة كتابة التيست (M-276 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99) ──
//   اتغير إيه: التيست كان بيثبّت «البيكر = ٨ أنواع وفيها جرار، وكل meta.DEFAULT_LISTS مقبول».
//   ليه: قرار محمد ١ يناير ٢٠٢٧ — السبعة المسعّرة (59a6663d3 · 7b0e9793f · 48a5fef21)، و«جرار/تريلا» برّه.
//     M-276: التيست بيتعاد كتابته على السلوك الجديد، مش بيتشال.
//   القياس المستقل: trucktype.js + server.js من 59a6663d3 ⇒ التيست لازم يفشل.
// ============================================================================
// 39-TRUCK-TYPES-PICKER — قايمة أنواع الشاحنات في شاشة الاختيار = السبعة اللي السيرفر بيقبلها على الإنشاء
//   node test/39-TRUCK-TYPES-PICKER.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
const D = require('../db');
const { SEVEN, TRAILER_FAMILY, seedSeven } = require('./_truck-seven');
seedSeven(D);
const M = require('../meta');
const TT = require('../trucktype');
const CTT = require('../clienttrucktypes');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// نفس الحسبة اللي portal.js بيبعتها للعميل في lists.truck_type_allowed
const picker = CTT.clientTruckTypes(TT.allowedLabels());
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/truck_type_allowed: _CTT\.clientTruckTypes\(require\('\.\/trucktype'\)\.allowedLabels\(\)\)/.test(P), '١) البوابة بتبعت truck_type_allowed من trucktype.allowedLabels (نفس التحقق)');
ok(/const ok = arr\(L\.truck_type_allowed\)/.test(APP), '٢) البيكر بيقرا truck_type_allowed الأول');
ok(JSON.stringify(picker) === JSON.stringify(SEVEN), '٣) البيكر = السبعة بالترتيب', picker);
ok(picker.length === 7, '٤) عدد الأنواع في البيكر ٧ بالظبط', picker.length);
for (const bad of CTT.HIDDEN) ok(!picker.some((t) => String(t).includes(bad)), '٥) مفيش نوع ممنوع في البيكر: ' + bad, picker);
ok(!picker.some((t) => TRAILER_FAMILY.includes(t)), '٦) «تريلا/ترلة/جرار» مش في البيكر', picker);
ok(picker.every((v) => TT.check(v).ok), '٧) كل اختيار في البيكر السيرفر بيقبله على الإنشاء', picker.filter((v) => !TT.check(v).ok));
ok(M.truckTypesI18n(picker).length === picker.length, '٨) الترجمة بترجع نفس العدد للبيكر');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
