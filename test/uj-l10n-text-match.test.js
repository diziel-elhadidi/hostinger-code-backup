'use strict';
// test/uj-l10n-text-match.test.js — UJ-L10N-TEXT
// العيب: h() بيمرّر كل نص ظاهر على tr()، فالنص المعروض في الإنجليزي بيبقى إنجليزي.
// أي مقارنة على textContent بنص عربي خام بتشتغل في العربي وتفشل في الإنجليزي — بصمت.
// التيست بيشغّل الهيلبرين الحقيقيين من app.js بمحرك ترجمة مصغّر، وبيتحقق من الأربع مواضع.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ---------- استخراج الهيلبرين الحقيقيين ----------
const iA = SRC.indexOf('const dzTxEq = ');
const iB = SRC.indexOf('\n', SRC.indexOf('const dzTxHas = '));
const has = iA > 0 && iB > iA;
ok(has, 'الهيلبرين dzTxEq/dzTxHas موجودين في app.js');
const slice = has ? SRC.slice(iA, iB) : '';

// محرك ترجمة مصغّر: قاموس عربي→إنجليزي زي اللي في الموقع
const DICT = { 'وحدة الحساب': 'Calculation unit', 'تفاصيل إضافية': 'More details', 'عربياتي': 'My trucks', 'الاسم بالكامل': 'Full name' };
const tr = (s) => { const k = String(s == null ? '' : s).trim(); return Object.prototype.hasOwnProperty.call(DICT, k) ? DICT[k] : s; };
const build = () => new Function('tr', slice + '\nreturn { dzTxEq, dzTxHas };')(tr);

if (has) {
  const { dzTxEq, dzTxHas } = build();
  // العربي: النص المعروض = النص الخام
  ok(dzTxEq('وحدة الحساب', 'وحدة الحساب') === true, 'عربي: التطابق بالشكل الخام');
  // الإنجليزي: النص المعروض مترجم، والمقارنة لازم تنجح برضه
  ok(dzTxEq('Calculation unit', 'وحدة الحساب') === true, 'إنجليزي: التطابق بالشكل المترجم');
  ok(dzTxEq('Calculation unit', 'وحدة الحساب') === true && dzTxEq('Full name', 'وحدة الحساب') === false, 'إنجليزي: مابيطابقش نص تاني');
  ok(dzTxHas('My trucks · 3', 'عربياتي') === true, 'إنجليزي: البحث الجزئي بيلاقي الشكل المترجم');
  ok(dzTxHas('طلبات', 'عربياتي') === false, 'مابيلاقيش حاجة مش موجودة');
  ok(dzTxEq('', '') === true && dzTxEq(null, '') === true, 'فاضي = فاضي (مفيش انهيار)');
  ok(dzTxHas('أي نص', '') === false, 'نص بحث فاضي مابيطابقش كل حاجة');
} else {
  ['dzTxEq', 'dzTxHas'].forEach((n) => { fail++; console.log('✗ ' + n + ' (مش موجود)'); });
}

// ---------- الأربع مواضع بتستخدم الهيلبر ----------
ok(/function agSecOf\(el\)[\s\S]{0,160}dzTxHas\(t, m\)/.test(SRC), 'شاشة الوكيل: تحديد القسم بيقبل النص المترجم');
ok(/dzTxEq\(String\(el\.textContent \|\| ''\)\.trim\(\)\.replace\([^)]*\), lb\)/.test(SRC), 'فورم الطلب: focusMissing بيقبل العنوان المترجم');
ok(/labels\.some\(\(t\) => dzTxHas\(\(f\.querySelector\('label'\) \|\| \{\}\)\.textContent \|\| '', t\)\)/.test(SRC), '«تفاصيل إضافية»: بيقبل العنوان المترجم');
ok(/dzTxEq\(o\.textContent, v\)/.test(SRC), 'التعبئة المسبقة: مطابقة الاختيار بتقبل النص المترجم');

// ---------- والقاعدة: مفيش مقارنة خام على textContent بنص عربي فاضلة ----------
const rawAr = SRC.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /textContent[^=]{0,40}(===|!==|\.indexOf|\.includes)\(?\s*'[^']*[\u0600-\u06FF]/.test(l) || /'[^']*[\u0600-\u06FF][^']*'\s*(===|!==)\s*[a-zA-Z_$][\w.]*\.textContent/.test(l));
ok(rawAr.length === 0, 'مفيش مقارنة خام على textContent بنص عربي في app.js', rawAr.map(([n, l]) => n + ': ' + l.trim().slice(0, 90)));

console.log('\nuj-l10n-text-match: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
