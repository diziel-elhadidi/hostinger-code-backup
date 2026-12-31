'use strict';
// test/uj-ux-empty-01.test.js — UJ-UX-EMPTY-01: بانل «تقييم القوة والالتزام» فاضي.
// العيب: ratingPanel كان بيرسم مستطيل كبير فاضي لما r.factors فاضية أو مش موجودة،
// والمستخدم يشوف صندوق من غير رقم ولا سبب. الإصلاح: جملة عربية مفهومة + حماية facRows.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const start = APP.indexOf('function ratingPanel(');
const end = APP.indexOf('function ratingLine(');
ok(start > -1 && end > start, 'دالة ratingPanel موجودة');
const RP = APP.slice(start, end);
const FAC = APP.slice(APP.indexOf('const facRows ='), APP.indexOf('function ratingPanel('));

// ١) حماية من factors مش مصفوفة (كانت fs.map بترمي على undefined)
ok(/const facRows = \(fs\) => \(Array\.isArray\(fs\) \? fs : \[\]\)\.map\(/.test(FAC), 'facRows بتحمي من factors مش مصفوفة', FAC.slice(0, 120));
ok(/const fs = Array\.isArray\(r\.factors\) \? r\.factors : \[\];/.test(RP), 'ratingPanel بيقرأ العوامل بأمان');

// ٢) الحالة الفاضية ليها جملة عربية، مش صندوق فاضي
ok(/مفيش بيانات كافية لعرض عوامل التقييم/.test(RP), 'الحالة الفاضية بتقول «مفيش بيانات كافية لعرض عوامل التقييم»');
ok(/الدرجة اللي فوق محسوبة من البيانات المتاحة بس/.test(RP), 'وفيها تفسير إن الدرجة من المتاح بس');
ok(/fs\.length \? h\('div', \{ class: 'hfac' \}, facRows\(fs\)/.test(RP), 'العوامل بتترسم لما فيه بيانات، والحالة الفاضية لما مفيش', RP.slice(0, 200));

// ٣) النص الفاضي جوه .hfac (مش بره) وبستايل سطر عادي — عشان .hfac>div صف مرن و.b عرضه 28px
ok(/const empty = h\('div', \{ class: 'hfac', style: 'line-height:1\.9' \}/.test(RP), 'الحالة الفاضية جوه .hfac بسطر عادي');
ok(/style: 'display:block;width:auto;text-align:start/.test(RP), 'العنوان مش بيتزنق في عرض 28px بتاع .hfac b');
ok(!/facRows\(r\.factors\)/.test(RP), 'مفيش نداء قديم لـ facRows(r.factors) من غير حماية');

// ٤) لو مفيش درجة أصلًا، البانل مش بيترسم خالص (مفيش صندوق فاضي)
ok(/function ratingPanel\(r, title\) \{ if \(!r \|\| r\.score == null\) return null;/.test(RP), 'مفيش درجة = مفيش بانل خالص');

// ٥) الحالة اللي فيها بيانات لسه شغالة: النص الأصلي موجود
ok(/الدرجة متوسط مرجّح للعوامل التي عليها بيانات فقط/.test(RP), 'الحالة اللي فيها عوامل لسه بتعرض شرح المتوسط المرجّح');

console.log('\nuj-ux-empty-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
