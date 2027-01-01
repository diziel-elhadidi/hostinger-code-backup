'use strict';
// ============================================================================
// TRUCK-TYPE-SENDS-LOCAL-52 + REQ-DECLARED-REQ-38 — «محلي/دولي» كان بيتبعت كأنه
//   نوع شاحنة (السيرفر: «نوع الشاحنة «محلي» مش نوع معروف»)، والقيمة المعلنة إجبارية
//   على السيرفر ومش إجبارية في الواجهة.
//   التيست بيشغّل نفس تعبيرات الفحص من public/app.js على قيم حقيقية.
//   node test/TRUCK-TYPE-SENDS-LOCAL-52.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');

// ١) فحص النطاق: «محلي»/«دولي» مش نوع شاحنة
const re = /\/\^\(محلي\|دولي\|دولى\|local\|international\)\$\/i/;
ok(re.test(src), 'فحص النطاق موجود في الفورم');
const isScope = (v) => /^(محلي|دولي|دولى|local|international)$/i.test(String(v || '').trim());
ok(isScope('محلي') === true, '«محلي» بيتلقط كـنطاق', 'محلي');
ok(isScope('دولي') === true, '«دولي» بيتلقط كـنطاق');
ok(isScope('Local') === true, '«Local» (شاشة إنجليزية) بيتلقط');
ok(isScope('تريلا ستارة') === false, '«تريلا ستارة» نوع حقيقي — بيعدّي');
ok(isScope('جامبو') === false, '«جامبو» بيعدّي');

// ٢) القيمة المعلنة بقت في قايمة الممنوع-يتخطى
const iMiss = src.indexOf("miss.push('القيمة المعلنة للبضاعة')");
ok(iMiss > 0, 'القيمة المعلنة بقت في miss');
const around = iMiss > 0 ? src.slice(iMiss - 420, iMiss + 60) : '';
ok(/cvIn\.value/.test(around), 'بتتقرا من نفس حقل الفورم (cvIn)');
ok(/!\(_cv > 0\)/.test(around), 'الشرط: أكبر من صفر');
ok(/STEP_WORDS/.test(src) && /3: \[[^\]]*القيمة المعلنة/.test(src), 'خطوة ٣ هي اللي بتتحاسب على القيمة المعلنة');

// ٣) الإرسال لسه بيبعت الاثنين في حقولهم
ok(/b\.cargo_value = _cv/.test(src), 'القيمة المعلنة بتتبعت في cargo_value');
ok(/truck_type: truckTypeBare\(\)/.test(src), 'نوع الشاحنة بيتحسب بـtruckTypeBare (مش النطاق)');

console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
process.exit(fail ? 1 : 0);
