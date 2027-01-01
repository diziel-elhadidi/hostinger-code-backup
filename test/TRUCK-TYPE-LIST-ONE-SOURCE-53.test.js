'use strict';
// ── سبب إعادة كتابة التيست (M-276 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99) ──
//   اتغير إيه: التيست كان بيثبّت «القايمة = كل أكواد typecode (١٨–١٩ نوع) وفيها جرار» ومقارنها بـmeta.DEFAULT_LISTS.
//   ليه: قرار محمد ١ يناير ٢٠٢٧ (TRUCK-LIST-SEVEN 59a6663d3 · TRUCK-TYPE-ONE-LIST 7b0e9793f ·
//     TRUCK-TYPE-STRICT-ON-CREATE 48a5fef21): القايمة المسعّرة سبعة، ومصدرها الواحد pricing.factors (من الإعدادات)،
//     و«تريلا/جرار» مرفوضين على الإنشاء. محمد (M-276): «التيستات دي بتختبر الطريقة القديمة، فهي اللي غلط مش الكود».
//   القياس المستقل: trucktype.js + server.js من 59a6663d3 ⇒ التيست لازم يفشل.
// ============================================================================
// TRUCK-TYPE-LIST-ONE-SOURCE-53 — قايمة أنواع العربية مصدر واحد = السبعة المسعّرة
//   node test/TRUCK-TYPE-LIST-ONE-SOURCE-53.test.js
// ============================================================================
const D = require('../db');
const { SEVEN, TRAILER_FAMILY, seedSeven } = require('./_truck-seven');
seedSeven(D);
const TT = require('../trucktype');
const TC = require('../typecode');
const CTT = require('../clienttrucktypes');
const PR = require('../pricing');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const allowed = TT.allowedLabels();
const factor = ((PR.get().factors || []).find((f) => f.id === 'truck') || {}).options || [];
ok(JSON.stringify(allowed) === JSON.stringify(SEVEN), '١) المسموح = السبعة بالترتيب', allowed);
ok(JSON.stringify(factor.map((o) => o.label)) === JSON.stringify(SEVEN), '٢) معامل التسعير truck = نفس السبعة (مصدر واحد)', factor.map((o) => o.label));
ok(JSON.stringify(CTT.clientTruckTypes(allowed)) === JSON.stringify(SEVEN), '٣) اللي بيوصل للعميل = نفس السبعة', CTT.clientTruckTypes(allowed));
ok(SEVEN.every((v) => TT.check(v).ok), '٤) كل واحد من السبعة مقبول على الإنشاء', SEVEN.filter((v) => !TT.check(v).ok));
ok(new Set(TT.allowedCodes()).size === 7, '٥) سبع أكواد مختلفة (مفيش تكرار)', TT.allowedCodes());
for (const v of TRAILER_FAMILY) { const r = TT.check(v); ok(!r.ok && r.why === 'NOT_PRICED', '٦) «' + v + '» مرفوض على الإنشاء (trailerAllowed=false)', r); }
const msg = String(TT.check('تريلا').message || '');
ok(SEVEN.every((v) => msg.includes(v)) && !/تريلا قلاب|فرداني/.test(msg), '٧) رسالة الرفض بتسرد السبعة بس', msg);
const bad = Object.keys(TC.LABELS).filter((c) => TC.codeOf(TC.LABELS[c]) !== c);
ok(bad.length === 0, '٨) كل تسمية في typecode بترجع لكودها في التحقق', bad);

console.log('\nTRUCK-TYPE-LIST-ONE-SOURCE-53: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
