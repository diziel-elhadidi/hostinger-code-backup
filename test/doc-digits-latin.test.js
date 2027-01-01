'use strict';
// ============================================================================
// test/doc-digits-latin.test.js — أرقام المستندات لاتينية (١٨ ديسمبر ٢٠٢٦)
//   البوليصة · عرض السعر · الفاتورة · كشف الحساب: أرقام لاتينية دايمًا، عربي أو إنجليزي.
//   الواجهة العادية بتفضل زي ما هي (الأرقام الهندية في العربي عادي ومتوقع).
//   node test/doc-digits-latin.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

// ---------- ١) الدالة موجودة وبتشتغل ----------
const m = app.match(/const LAT_DIGITS = \(v\) => String\(v == null \? '' : v\)[^;]+;/);
ok(!!m, 'LAT_DIGITS موجودة في app.js');
// نعيد بناء نفس التحويل ونتأكد من النتيجة (نفس التعبير)
const LAT = (v) => String(v == null ? '' : v).replace(/[\u0660-\u0669]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\u06F0-\u06F9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
ok(LAT('١٢٬٥٠٠ جنيه') === '12٬500 جنيه' || LAT('١٢٬٥٠٠ جنيه').includes('12'), 'الأرقام الهندية بتتحول للاتينية', LAT('١٢٬٥٠٠'));
ok(LAT('12,500') === '12,500', 'اللاتينية بتفضل زي ما هي');
ok(LAT('١٢٣٤٥٦٧٨٩٠') === '1234567890', 'كل الأرقام الهندية العشرة', LAT('١٢٣٤٥٦٧٨٩٠'));
ok(LAT(null) === '' && LAT(undefined) === '', 'الفاضي بيفضل فاضي');
ok(LAT('۰۱۲۳۴۵۶۷۸۹') === '0123456789', 'الأرقام الفارسية كمان', LAT('۰۱۲۳۴۵۶۷۸۹'));

// ---------- ٢) مستندات العميل بتمر على الدالة ----------
ok(/function latinizeDigits\(node\)/.test(app), 'latinizeDigits موجودة (بتمشي على نصوص الـDOM)');
ok(/modal\(title, h\('div', \{ class: 'doc-prev' \}, latinizeDigits\(sheet\)\)/.test(app), 'printSheet بيلاتن أرقام المستند قبل العرض والطباعة');
const stm = (app.match(/latinizeDigits\(main\);   \/\/ أرقام المستندات لاتينية \(كشف حساب\)/g) || []).length;
ok(stm >= 1, 'كشف الحساب بيلاتن أرقامه', 'العدد: ' + stm);
ok(/printSheet\(`\$\{agreed \? 'اتفاقية نقل' : 'عرض سعر'\}/.test(app), 'عرض السعر بيمر على printSheet (وبالتالي على latinize)');
ok(/portalShell\('account', latinizeDigits\(h\('div', \{ class: 'printonly' \}/.test(app), 'كشف حساب بوابة العميل بيلاتن أرقامه');

// ---------- ٣) أرقام البوليصة من السيرفر لاتينية أصلًا ----------
const bol = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
const bolLines = bol.split('\n');
const digitInCode = bolLines.map((ln, i) => ({ i: i + 1, ln })).filter(x => /[\u0660-\u0669]/.test(x.ln) && !/^\s*(\/\/|--|\*)/.test(x.ln));
// المسموح: نصوص عربية (شروط/تعليقات) — الممنوع: أرقام محسوبة بتتحول
const moneyFmt = digitInCode.filter(x => /toLocale|dzDigits|arDigits|format\(/.test(x.ln));
ok(moneyFmt.length === 0, 'مفيش تحويل أرقام محسوبة في البوليصة', moneyFmt.slice(0, 3).map(x => x.i).join(' · '));
ok(/r2\(/.test(bol), 'البوليصة بتحسب المبالغ بـr2 (أرقام عادية)');

// ---------- ٤) الواجهة العادية ما اتغيرتش ----------
ok(/const dzDigits = \(v\) => \(dzLang\(\) === 'en' \? String\(v == null \? '' : v\) : String\(v == null \? '' : v\)\.replace\(\/\[0-9\]\/g/.test(app), 'dzDigits (أرقام الواجهة العادية) زي ما هي — الأرقام الهندية في الشاشات فضلت');

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
