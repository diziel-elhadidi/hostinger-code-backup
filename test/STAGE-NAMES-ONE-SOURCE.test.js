'use strict';
// ============================================================================
// DRIVER-STAGE-NAMES-MISMATCH — مرجع واحد لأسماء المراحل
// ----------------------------------------------------------------------------
// كان فيه ٣ جداول لنفس المرحلة: stages.NAMES · stages.DRIVER_LABELS ·
// driver-stage-events.STAGE_AR. قرار main: المعتمد NAMES وبس.
// التيست بيفشل لو ظهر اسم رابع لنفس المرحلة في أي موديول.
//   node test/STAGE-NAMES-ONE-SOURCE.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const S = require('../stages');
const DSE = require('../driver-stage-events');

// ١) أزرار السائق = أسماء المراحل
const bad = S.DRIVER_STAGES.filter((n) => S.DRIVER_LABELS[n] !== S.NAMES[n]);
ok(bad.length === 0, '١) كل أزرار السائق بتاخد اسمها من NAMES بالحرف', bad.map((n) => n + ':' + S.DRIVER_LABELS[n] + '≠' + S.NAMES[n]));

// ٢) لحظات أحداث المراحل اللي هي مراحل حقيقية = NAMES
const SO = DSE.STAGE_OF || {};
ok(Object.keys(SO).length > 0, '٠) STAGE_OF موجود — خريطة اللحظات لمراحلها');
const stagePhases = ['arrive_load', 'load_end', 'arrive_drop', 'unload_end'];
const bad2 = stagePhases.filter((p) => !SO[p] || DSE.STAGE_AR[p] !== S.NAMES[SO[p]]);
ok(bad2.length === 0, '٢) STAGE_AR للّحظات اللي هي مراحل بياخد اسمه من NAMES', bad2.map((p) => p + ':' + DSE.STAGE_AR[p] + '≠' + S.NAMES[SO[p]]));

// ٣) مفيش جدول أسماء رابع: أسماء المراحل ما تتكررش كـ«اسم مرحلة» في أي ملف تاني
const names = Object.values(S.NAMES);
const root = path.join(__dirname, '..');
const skip = new Set(['stages.js', 'i18n.js', 'schema.sql', 'stages.js.before-statusstage']);
const hits = [];
for (const f of fs.readdirSync(root)) {
  if (!f.endsWith('.js') || skip.has(f)) continue;
  // الاحتياطي (`|| 'اسم'`) مش جدول أسماء — بيتشال قبل الفحص (لو stages مش محمّل وقت التحميل الدائري)
  const txt = fs.readFileSync(path.join(root, f), 'utf8').replace(/\|\|\s*'[^']*'/g, '');
  for (const n of ['وصول للتحميل', 'تحرك للتسليم', 'وصول للتسليم']) {
    if (txt.includes("'" + n + "'") || txt.includes('"' + n + '"')) hits.push(f + ':' + n);
  }
}
ok(hits.length === 0, '٣) مفيش ملف تاني بيعرّف اسم مرحلة بنفسه (مفيش جدول رابع)', hits);

// ٤) كل اسم مرحلة ليه ترجمة في i18n (الشاشة الإنجليزية مايظهرش فيها عربي)
const i18n = fs.readFileSync(path.join(root, 'i18n.js'), 'utf8');
const missing = names.filter((n) => !i18n.includes("'" + n + "'"));
ok(missing.length === 0, '٤) كل أسماء المراحل الـ١٥ موجودة في i18n', missing);

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
