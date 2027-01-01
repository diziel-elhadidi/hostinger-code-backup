'use strict';
// ============================================================================
// REQ-WAYBILL-REQ-37 — «البوليصة» إجبارية في خطوة ٤، لكن «التالي» كان بيعدّي
// والرفض بييجي في الإرسال النهائي (خطوة ٦).
//   السبب: stepMissing(n) كان بيفلتر validate(1) بس، فحقوق validate(2)/validate(4)
//   (زي «البوليصة: إزاي تتسلم؟» و«أساس السعر») ماكانتش بتتحاسب في خطوتها.
//   الحارس ده بيثبت إن الفحص بقى بيقرا التلاتة، وإن كلمة «البوليصة» مربوطة بخطوة ٤.
//   الإثبات النهائي على الشاشة: «التالي» في خطوة ٤ لازم يوقف.
//   node test/REQ-WAYBILL-REQ-37.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');

// ١) stepMissing بيقرا الفحوص التلاتة مش واحد
const iStep = src.indexOf('const stepMissing = (n) =>');
ok(iStep > 0, 'stepMissing موجودة');
const stepLine = iStep > 0 ? src.slice(iStep, src.indexOf('\n', iStep)) : '';
ok(/validate\(1\)/.test(stepLine) && /validate\(2\)/.test(stepLine) && /validate\(4\)/.test(stepLine),
  'stepMissing بتقرا validate(1) وvalidate(2) وvalidate(4)', stepLine.slice(0, 120));

// ٢) «البوليصة: إزاي تتسلم؟» بتتولد في الفحص (validate 2) لما الأوراق مطلوبة
const iV2 = src.indexOf('if (papersReq() && !w.unload_papers.value)');
ok(iV2 > 0, 'فحص «البوليصة: إزاي تتسلم؟» موجود');
ok(iV2 > 0 && /البوليصة/.test(src.slice(iV2, iV2 + 120)), 'الفحص بيرفع ليبل البوليصة');

// ٣) خطوة ٤ مربوطة بكلمة «البوليصة» — يعني الليبل هيتحاسب في خطوته
const iWords = src.indexOf('const STEP_WORDS = {');
const wordsBlock = iWords > 0 ? src.slice(iWords, src.indexOf('};', iWords)) : '';
ok(iWords > 0, 'STEP_WORDS موجودة');
const m4 = /\n\s*4:\s*\[([^\]]*)\]/.exec(wordsBlock);
ok(!!m4, 'STEP_WORDS فيها تعريف خطوة ٤');
ok(m4 && /البوليصة/.test(m4[1]), 'خطوة ٤ بتشمل كلمة «البوليصة»', m4 && m4[1].slice(0, 100));

// ٤) الإرسال النهائي لسه بيفحص ١ و٢ و٤ (مااتغيرش)
ok(/for \(const n of \[1, 2, 4\]\)/.test(src), 'الإرسال النهائي لسه بيفحص ١ و٢ و٤');

console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
process.exit(fail ? 1 : 0);
