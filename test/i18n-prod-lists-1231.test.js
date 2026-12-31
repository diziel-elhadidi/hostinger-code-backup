'use strict';
// ============================================================================
// LIST-I18N-1231 (b): قوايم /api/public على برود — ٣٥ قيمة كان en = ar
//   node test/i18n-prod-lists-1231.test.js
//
// القيم تحت منقولة حرفيًا من قراءة /api/public على برود (ملف
// i18n-35-untranslated-71c62d1a.csv — 2026-12-31). التيست بينفّذ i18nFor الحقيقية
// في i18n.js على نفس القوايم، وبيتأكد إن كل قيمة عربية بترجع إنجليزي مختلف عنها.
// ============================================================================
const I = require('../i18n');
const AR = /[\u0600-\u06FF]/;
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const PROD_LISTS = {
  truck_types: ['تريلا', 'جرار', 'لوبيد'],
  permit_options: ['مفيش تصاريح'],
  transport_types: ['نقل ثقيل', 'نقل خفيف', 'جابو', 'نقل مواي', 'مقطورة', 'ظلط ونقل مواد', 'نقل دولي'],
  payment_methods: ['نقدي', 'تحويل بنكي', 'إنستاباي', 'محفظة إلكترونية', 'فودافون كاش', 'شيك', 'مقاصة'],
  trailer_types: ['ستارة', 'جوانب (صندوق)', 'فرش (سطحة)', 'قلاب', 'مبردة', 'حاويات', 'لوبد (معدات ثقيلة)', 'صهريج', 'ناقلة سيارات', 'أخرى'],
  price_units: ['طن', 'كيلو', 'متر', 'م3', 'لتر', 'عربية', 'بالتة'],
};

t('كل قيمة من قوايم برود الـ٣٥ بترجع إنجليزي مختلف عن العربي', () => {
  const out = I.i18nFor(PROD_LISTS);
  const bad = [];
  let seen = 0;
  for (const k of Object.keys(out)) for (const it of out[k]) {
    if (!AR.test(String(it.ar))) continue;
    seen++;
    if (!String(it.en || '').trim() || String(it.en) === String(it.ar)) bad.push(k + ': ' + it.ar);
  }
  ok(seen === 35, 'عدد القيم المقروءة: ' + seen);
  ok(bad.length === 0, bad.length + ' قيمة: ' + bad.slice(0, 8).join(' · '));
});

t('القيم اللي كانت ناقصة على برود اترجمت (تريلا · جرار · لوبيد · مفيش تصاريح)', () => {
  const out = I.i18nFor({ truck_types: ['تريلا', 'جرار', 'لوبيد'], permit_options: ['مفيش تصاريح'] });
  const map = {};
  for (const k of Object.keys(out)) for (const it of out[k]) map[it.ar] = it.en;
  ok(map['تريلا'] === 'Trailer', 'تريلا: ' + map['تريلا']);
  ok(map['جرار'] === 'Tractor unit', 'جرار: ' + map['جرار']);
  ok(map['لوبيد'] === 'Lowbed trailer', 'لوبيد: ' + map['لوبيد']);   // 2026-12-31: ترجمة واحدة لكل كود (UJ-I18N-5)
  ok(map['مفيش تصاريح'] === 'No permits required', 'مفيش تصاريح: ' + map['مفيش تصاريح']);
});

t('الكتالوج فيه نفس القيم (مسار الواجهة) مش نسخة حرفية', () => {
  const w = {}; w.window = w;
  require('node:vm').createContext(w);
  require('node:vm').runInContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8'), w);
  const C = w.I18N_EN || {};
  const bad = Object.keys(PROD_LISTS).flatMap((k) => PROD_LISTS[k]).filter((ar) => AR.test(ar) && (!C[ar] || C[ar] === ar));
  ok(bad.length === 0, bad.length + ' قيمة: ' + bad.slice(0, 8).join(' · '));
});

console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
