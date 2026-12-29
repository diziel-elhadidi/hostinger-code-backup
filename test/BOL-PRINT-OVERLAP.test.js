'use strict';
// ============================================================================
// test/BOL-PRINT-OVERLAP.test.js — البند: BOL-PRINT-OVERLAP
//   «قسم ٥ العربية والسائق بيتداخل مع بلوك التوقيعات — الصفوف مش مقروءة»
//   الفحص البنيوي: الأقسام مابتتقصّش ومابتتراكبش، والصفحة مش مقفولة على ارتفاع ثابت،
//   ومفيش عنصر ثابت (absolute/fixed) في تخطيط الطباعة.
//   node test/BOL-PRINT-OVERLAP.test.js
// ============================================================================
const N = require('./_named')('BOL-PRINT-OVERLAP');
const D = N.boot();
const SRC = N.read('bol.js');

N.ok(/\.sec\{[^}]*break-inside:\s*avoid/.test(SRC), '١) القسم مايتقسمش بين صفحتين (break-inside: avoid)');
N.ok(/\.sec\{[^}]*page-break-inside:\s*avoid/.test(SRC), '٢) ودعم الطباعة القديمة (page-break-inside: avoid)');
N.ok(/\.sec\{[^}]*position:\s*static/.test(SRC), '٣) مفيش تموضع ثابت جوه الأقسام');
N.ok(/\.page\{height:auto !important/.test(SRC), '٤) الصفحة مش مقفولة على ارتفاع ثابت (مايقصّش التوقيعات)');
const PRINT_CSS = SRC.slice(SRC.indexOf('@media print'));
N.ok(PRINT_CSS.length > 100 && /\.page\{[^}]*overflow:\s*visible/.test(PRINT_CSS), '٥) في وضع الطباعة الصفحة مش بتقص المحتوى (overflow: visible)');
const sec5 = SRC.slice(SRC.indexOf("'العربية والسائق'"), SRC.indexOf("'العربية والسائق'") + 2500);
N.ok(sec5.length > 100, '٦) قسم العربية والسائق موجود');
N.ok(!/position:\s*(absolute|fixed)/.test(sec5), '٧) قسم ٥ مافيهوش عنصر ثابت بيركب فوق التوقيعات');
N.ok(!/height:\s*\d+mm/.test(sec5), '٨) قسم ٥ مش مربوط بارتفاع ثابت بالملّيمتر');
N.done();
