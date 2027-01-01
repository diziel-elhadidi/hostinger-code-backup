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

// ١ يناير ٢٠٢٧ (BOL-PRINT-OVERLAP): الحكم القديم «القسم نفسه مايتقسّش» اتنقض بقرار UJ-PRINT-01
//   في bol.js:1386-1389 (٣١ ديسمبر): «الأقسام كانت break-inside:avoid فصفحة ١ تطلع نصها فاضي …
//   الأقسام بقت تكمّل بين الصفحتين، وكل صف/توقيع/بند لسه مايتقطعش». فالفحص بقى على نية البند:
//   مفيش صف ولا توقيع ولا بند بيتقطع — مش القسم كله.
N.ok(/\.sec\{[^}]*break-inside:\s*auto/.test(SRC) && /\.sec\{[^}]*page-break-inside:\s*auto/.test(SRC), '١) الأقسام بتكمّل بين الصفحتين (قرار UJ-PRINT-01) — مفيش صفحة نصها فاضي');
N.ok(/table\.t tr,\.money tr,\.sigs>div\{break-inside:avoid;page-break-inside:avoid\}/.test(SRC), '٢) الصفوف والتوقيعات مايتقطعوش (bol.js:1396)');
N.ok(/\.term\{break-inside:avoid/.test(SRC), '٢ب) بنود الشروط مايتقطعوش (bol.js:1354)');
N.ok(/\.sec\{[^}]*position:\s*static/.test(SRC), '٣) مفيش تموضع ثابت جوه الأقسام');
N.ok(/\.page\{height:auto !important/.test(SRC), '٤) الصفحة مش مقفولة على ارتفاع ثابت (مايقصّش التوقيعات)');
const PRINT_CSS = SRC.slice(SRC.indexOf('@media print'));
N.ok(PRINT_CSS.length > 100 && /\.page\{[^}]*overflow:\s*visible/.test(PRINT_CSS), '٥) في وضع الطباعة الصفحة مش بتقص المحتوى (overflow: visible)');
const sec5 = SRC.slice(SRC.indexOf("'العربية والسائق'"), SRC.indexOf("'العربية والسائق'") + 2500);
N.ok(sec5.length > 100, '٦) قسم العربية والسائق موجود');
N.ok(!/position:\s*(absolute|fixed)/.test(sec5), '٧) قسم ٥ مافيهوش عنصر ثابت بيركب فوق التوقيعات');
N.ok(!/height:\s*\d+mm/.test(sec5), '٨) قسم ٥ مش مربوط بارتفاع ثابت بالملّيمتر');
N.done();
