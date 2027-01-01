'use strict';
// ============================================================================
// test/LEGACY-TRUCK-TYPES-RENDER.test.js — نقلات قديمة بأنواع مش في قايمة العميل
// (١ يناير ٢٠٢٧ — قرار main: القايمة بقت ٨ والسيرفر لسه بيقبل ١٩. الطلبات القديمة بأنواع
//  مخفية لازم تترندر باسمها عربي وإنجليزي، وتفضل مقبولة عند التعديل، وتفضل مخفية في طلب جديد.)
// التشغيل: node test/LEGACY-TRUCK-TYPES-RENDER.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const AR = /[\u0600-\u06FF]/;

const TC = require('../typecode');
const TT = require('../trucktype');
const CTT = require('../clienttrucktypes');

const allLabels = Object.keys(TC.LABELS).map((c) => TC.LABELS[c]);
const shown = new Set(CTT.clientTruckTypes(TT.allowedLabels()));
const legacy = allLabels.filter((l) => !shown.has(l));
ok(legacy.length > 0, '١) فيه أنواع مقبولة ومخفية عن العميل (الحالة القديمة)', legacy.length);

// ١) كل نوع قديم له كود واسم إنجليزي — يترندر باسمه في اللغتين
const noCode = legacy.filter((l) => !TC.codeOf(l));
ok(noCode.length === 0, '٢) كل نوع قديم ليه كود معروف', noCode);
const noEn = legacy.filter((l) => { const c = TC.codeOf(l); return !c || !TC.LABELS_EN[c]; });
ok(noEn.length === 0, '٣) كل نوع قديم ليه اسم إنجليزي (مش فاضي ومش undefined)', noEn);
const badEn = legacy.filter((l) => { const c = TC.codeOf(l); return c && AR.test(String(TC.LABELS_EN[c] || '')); });
ok(badEn.length === 0, '٤) الاسم الإنجليزي للنوع القديم مافيهوش عربي', badEn);

// ٢) التعديل: النوع القديم لسه مقبول من السيرفر (مش بيترفض ٤٠٠ لما العميل يعدّل طلبه)
const rejected = legacy.filter((l) => { try { return !TT.check(l).ok; } catch (e) { return true; } });
ok(rejected.length === 0, '٥) النوع القديم مقبول عند التعديل (مش ٤٠٠)', rejected);

// ٣) طلب جديد: لسه مخفي
const shownNow = legacy.filter((l) => shown.has(l));
ok(shownNow.length === 0, '٦) النوع القديم لسه مخفي عن الطلب الجديد', shownNow);

// ٤) الشاشة: القيمة الحالية بتتضاف للقايمة لما العميل يفتح طلب قديم (مش بتتشال)
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/const TRUCK_KINDS_LIVE = \(cur\)/.test(SRC), '٧) TRUCK_KINDS_LIVE بتاخد القيمة الحالية');
ok(/withCur\(ok\)/.test(SRC) && /withCur\(TRUCK_KINDS\)/.test(SRC), '٨) القيمة الحالية بتتضاف لكل فروع القايمة');
ok(/TRUCK_KINDS_LIVE\(vehP && vehP\.value\)/.test(SRC), '٩) البيكر بيبعت نوعه الحالي للقايمة');

console.log('\nLEGACY-TRUCK-TYPES-RENDER: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
