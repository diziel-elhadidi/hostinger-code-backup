'use strict';
// ── سبب إعادة كتابة التيست (M-276 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99) ──
//   اتغير إيه: فحص ٥ كان «النوع القديم مقبول دايمًا (check من غير سياق)»، وفحوص ٧–٩ كانت على withCur/TRUCK_KINDS_LIVE(cur)
//     في public/app.js (اتشالوا في 795e3506e). دلوقتي: القديم مرفوض على الإنشاء، ومقبول في التعديل بس لو هو نفس النوع المخزّن.
//   ليه: قرار محمد ١ يناير ٢٠٢٧ — TRUCK-TYPE-STRICT-ON-CREATE (48a5fef21): «الإنشاء يرفض أي نوع بره السبعة ·
//     التعديل بيتسامح لو النوع المخزّن هو نفسه» (العروض القديمة تفضل قابلة للتعديل). M-276: القديم grandfathered في التعديل بس.
//   القياس المستقل: trucktype.js + server.js من 59a6663d3 ⇒ فحوص ٥ و٧ و٨ لازم تفشل.
// ============================================================================
// LEGACY-TRUCK-TYPES-RENDER — الطلبات القديمة بأنواع برّه السبعة
//   node test/LEGACY-TRUCK-TYPES-RENDER.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const D = require('../db');
const { SEVEN, seedSeven } = require('./_truck-seven');
seedSeven(D);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const AR = /[\u0600-\u06FF]/;
const TC = require('../typecode');
const TT = require('../trucktype');
const CTT = require('../clienttrucktypes');

const sevenCodes = new Set(SEVEN.map((v) => TC.codeOf(v)));
const legacy = Object.keys(TC.LABELS).filter((c) => !sevenCodes.has(c)).map((c) => TC.LABELS[c]);
ok(legacy.length > 0, '١) فيه أنواع قديمة برّه السبعة', legacy.length);

// العرض: كل نوع قديم له كود واسم إنجليزي — الطلب القديم يترندر باسمه في اللغتين
ok(legacy.every((l) => !!TC.codeOf(l)), '٢) كل نوع قديم ليه كود معروف', legacy.filter((l) => !TC.codeOf(l)));
ok(legacy.every((l) => !!TC.LABELS_EN[TC.codeOf(l)]), '٣) كل نوع قديم ليه اسم إنجليزي', legacy.filter((l) => !TC.LABELS_EN[TC.codeOf(l)]));
ok(legacy.every((l) => !AR.test(String(TC.LABELS_EN[TC.codeOf(l)] || ''))), '٤) الاسم الإنجليزي للنوع القديم مافيهوش عربي');

// الإنشاء: مرفوض
const onCreate = legacy.filter((l) => TT.check(l).ok);
ok(onCreate.length === 0, '٥) النوع القديم مرفوض على الإنشاء (NOT_PRICED)', onCreate);
// التعديل: النوع المخزّن نفسه مقبول (grandfathered)
const sameEdit = legacy.filter((l) => !TT.check(l, { previous: l }).ok);
ok(sameEdit.length === 0, '٦) التعديل بنفس النوع المخزّن مقبول (مش ٤٠٠)', sameEdit);
// التعديل لنوع قديم تاني: مرفوض — التسامح للنوع المخزّن بس
const [a, b] = legacy; const sw = TT.check(b, { previous: a });
ok(!sw.ok && sw.why === 'NOT_PRICED', '٧) التعديل من نوع قديم لنوع قديم تاني مرفوض', { from: a, to: b, r: sw });
// المسار الداخلي بيبعت النوع المخزّن للتحقق
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/require\('\.\/trucktype'\)\.assert\(out\.truck_type, \{ previous: existing \? existing\.truck_type : null \}\)/.test(SRV), '٨) server.js بيبعت النوع المخزّن (previous) لتحقق العروض');
// طلب جديد: القديم مش في البيكر
const picker = new Set(CTT.clientTruckTypes(TT.allowedLabels()));
ok(legacy.every((l) => !picker.has(l)), '٩) النوع القديم مش ظاهر في اختيار الطلب الجديد', legacy.filter((l) => picker.has(l)));

console.log('\nLEGACY-TRUCK-TYPES-RENDER: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
