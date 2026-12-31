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
// الهيلبرين في الملف المشترك — والملف لازم يتحمّل قبل app.js
const SHARED_PATH = path.join(__dirname, '..', 'public', 'dz-l10n.js');
const SHARED = fs.readFileSync(SHARED_PATH, 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const has = /function dzTxEq\(/.test(SHARED) && /function dzTxHas\(/.test(SHARED) && /function dzRaw\(/.test(SHARED);
ok(has, 'dz-l10n.js فيه dzTxEq · dzTxHas · dzRaw');
ok(HTML.indexOf('/dz-l10n.js') > 0 && HTML.indexOf('/dz-l10n.js') < HTML.indexOf('/app.js'), 'index.html بيحمّل dz-l10n.js قبل app.js');
ok(!/const dzTxEq = /.test(SRC), 'app.js مابيعرّفش نسخته الخاصة (مفيش تكرار)');

// محرك ترجمة مصغّر: قاموس عربي→إنجليزي زي اللي في الموقع
const DICT = { 'وحدة الحساب': 'Calculation unit', 'تفاصيل إضافية': 'More details', 'عربياتي': 'My trucks', 'الاسم بالكامل': 'Full name' };
const tr = (s) => { const k = String(s == null ? '' : s).trim(); return Object.prototype.hasOwnProperty.call(DICT, k) ? DICT[k] : s; };
globalThis.tr = tr;   // dz-l10n.js بيقرا window.tr / globalThis.tr وقت النداء
const L = require(SHARED_PATH);

if (has) {
  const { dzTxEq, dzTxHas } = L;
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

// ---------- نص المستخدم مابيتترجمش ----------
ok(/dzRaw\(c\.body\)/.test(SRC), 'نص التعليق بيتعرض خام (dzRaw)');
ok(/dzRaw\(a\.note\)/.test(SRC), 'ملاحظة النشاط بتتعرض خام');
ok(/dzRaw\(x\.summary\)/.test(SRC), 'ملخص التواصل بيتعرض خام');
ok(/dzTxEq\(\(i\.el\.querySelector\('\.cmt-b'\) \|\| \{\}\)\.textContent, a\.note\)/.test(SRC), 'مطابقة النشاط المكرر بقت تقبل الشكلين');
ok(!/class: 'cmt-b' \}, [a-z]\.(body|note|summary)\)/.test(SRC), 'مفيش نص مستخدم لسه بيعدي على tr()');

console.log('\nuj-l10n-text-match: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
