'use strict';
// ============================================================================
// UJ-I18N-2 (واجهة إنجليزي) · UJ-I18N-EDGE (نصوص الفواصل الطرفية)
//   node test/uj-i18n-coverage.test.js
//
// التيست بينفّذ كتالوج public/i18n-en.js الحقيقي في vm، وبيقرا نصوص الواجهة
// الحقيقية من ملفات public/ ويقيس التغطية الفعلية: كام نص عربي ليه ترجمة إنجليزية
// وكام لسه من غيرها. الأرقام مطبوعة في آخر التشغيل.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const PUB = path.join(__dirname, '..', 'public');
const AR = /[\u0600-\u06FF]/;
const LAT = /[A-Za-z]/;

const w = {}; w.window = w;
const ctx = vm.createContext(w);
vm.runInContext(fs.readFileSync(path.join(PUB, 'i18n-en.js'), 'utf8'), ctx, { filename: 'i18n-en.js' });
const C = w.I18N_EN;
const KEYS = Object.keys(C || {});
// نفس تطبيع المفتاح اللي app.js بيستخدمه وقت التشغيل: ضمّ المسافات + trim.
const NORMK = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
const NKEYS = new Set(KEYS.map(NORMK));

// UJ-I18N-2 (٣١ ديسمبر ٢٠٢٦): النصوص اللي مش نصوص واجهة مسجّلة بسبب مكتوب لكل واحد
// في i18n/non-ui-strings.json (regex · url · enum-key · fragment). التيست بيستثنيها
// ويطبع عددها في سطر الأرقام — استثناء موثّق، مش تغطية مخفية.
const NON_UI = (() => {
  try { const j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'non-ui-strings.json'), 'utf8')); return new Map((j.items || []).map((x) => [x.ar, x])); }
  catch (e) { return new Map(); }
})();
function arLiterals(file) {
  // المستخرِج الموحّد: scripts/i18n-scan.js — بيقرا حرف حرف، بيفرّق بين نص وتعليق وregex،
  // وبيغطي علامات التنصيص التلاتة (' " `). قبل كده كان تعبير نمطي على علامة واحدة بس،
  // وكان بيقول «صفر» على public/app.js وفيه ١١٩ نص من غير ترجمة في نصوص مزدوجة/backtick.
  const S = require('../scripts/i18n-scan.js');
  const out = new Set();
  for (const it of S.literals(fs.readFileSync(path.join(PUB, file), 'utf8'))) {
    if (!S.isUiText(it.ar)) continue;
    if (NON_UI.has(it.ar) || NON_UI.has(S.NORM(it.ar))) continue;
    out.add(it.ar);
  }
  return [...out];
}

t('الكتالوج بيتحمّل وفيه أكتر من ١٥ ألف مفتاح', () => {
  ok(C && typeof C === 'object', 'الكتالوج مش متحمّل');
  ok(KEYS.length > 15000, 'عدد المفاتيح قليل: ' + KEYS.length);
});

t('كل مفتاح ليه قيمة مش فاضية', () => {
  const empty = KEYS.filter((k) => !String(C[k] || '').trim());
  ok(empty.length === 0, 'مفاتيح بقيمة فاضية: ' + empty.length + ' مثال: ' + empty.slice(0, 3).join(' · '));
});

t('المتغيّرات ({n} · {x}) محفوظة زي ما هي في الترجمة', () => {
  const bad = [];
  for (const k of KEYS) {
    const vars = (k.match(/\{[a-z0-9_]+\}/gi) || []).sort().join(',');
    if (!vars) continue;
    const got = (String(C[k]).match(/\{[a-z0-9_]+\}/gi) || []).sort().join(',');
    const lost = vars.split(',').filter((v) => v && !got.split(',').includes(v));
    // مفتاح فيه ${...} ديناميكي — ممكن الترجمة تضيف متغيّر مش في نص المفتاح
    const dynamic = k.includes('${');
    if (lost.length || (!dynamic && vars !== got)) bad.push(k.slice(0, 40));
  }
  ok(bad.length === 0, 'مفاتيح فقدت متغيّراتها: ' + bad.length + ' مثال: ' + bad.slice(0, 3).join(' · '));
});

t('شاشة /dashboard مغطاة ١٠٠٪', () => {
  const lits = arLiterals('dash-app.js');
  const miss = lits.filter((s) => !(s in C) && !NKEYS.has(NORMK(s)));
  ok(lits.length > 5, 'نصوص الشاشة قليلة: ' + lits.length);
  ok(miss.length === 0, 'نصوص من غير ترجمة: ' + miss.slice(0, 3).join(' · '));
});

let APP = { total: 0, missing: [] };
t('شاشة الموظفين (app.js): تغطية ٨٠٪ على الأقل', () => {
  const lits = arLiterals('app.js');
  const miss = lits.filter((s) => !(s in C) && !NKEYS.has(NORMK(s)));
  APP = { total: lits.length, missing: miss };
  const cov = 100 * (lits.length - miss.length) / lits.length;
  ok(cov >= 80, 'التغطية ' + cov.toFixed(1) + '% (' + miss.length + ' من ' + lits.length + ' من غير ترجمة)');
});

let EDGE = { total: 0, missing: [] };
t('UJ-I18N-EDGE: نصوص الفاصل الطرفي (— · ·) ليها ترجمة', () => {
  const lits = arLiterals('app.js').filter((s) => /—|·/.test(s));
  const miss = lits.filter((s) => !(s in C) && !NKEYS.has(NORMK(s)));
  EDGE = { total: lits.length, missing: miss };
  ok(lits.length >= 50, 'عدد نصوص الفاصل قليل: ' + lits.length);
  ok(miss.length === 0, miss.length + ' نص بفاصل من غير ترجمة من ' + lits.length + ' — مثال: ' + miss.slice(0, 3).map((x) => x.slice(0, 40)).join(' · '));
});

t('مفاتيح الكتالوج اللي فيها فاصل طرفي مترجمة كلها', () => {
  const edgeKeys = KEYS.filter((k) => /—|·/.test(k));
  const bad = edgeKeys.filter((k) => !LAT.test(String(C[k])));
  ok(edgeKeys.length > 100, 'مفاتيح الفاصل قليلة: ' + edgeKeys.length);
  ok(bad.length === 0, 'مفاتيح فاصل بترجمة مش إنجليزية: ' + bad.length);
});

console.log('[مستثنى بسبب مكتوب] ' + NON_UI.size + ' نص مش نص واجهة (regex · url · enum-key · fragment) — i18n/non-ui-strings.json');
console.log('\n[أرقام] كتالوج: ' + KEYS.length + ' مفتاح · app.js: ' + APP.total + ' نص عربي، ' + APP.missing.length + ' من غير ترجمة (' + (100 * APP.missing.length / APP.total).toFixed(1) + '%) · نصوص الفاصل: ' + EDGE.total + '، ' + EDGE.missing.length + ' من غير ترجمة');
if (EDGE.missing.length) console.log('[أمثلة ناقصة] ' + EDGE.missing.slice(0, 5).map((x) => x.slice(0, 50)).join(' | '));
console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
