'use strict';
// ============================================================================
// UJ-I18N-4 — أسماء الأطراف عربي/إنجليزي (التحويل الصوتي الحقيقي)
//   node test/uj-i18n-4.test.js
//
// القاعدة (قرار محمد ١٥ ديسمبر): الاسم الأصلي ما بيتغيّرش، والتحويل الصوتي
// بيطلع نفس الشكل لنفس الاسم كل مرة. التيست بينادي names.translit/word/disp الحقيقية.
// ============================================================================
const N = require('../names');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

t('UJ-I18N-4: أسماء معروفة بتتحول للاتيني الصحيح', () => {
  ok(N.translit('محمد') === 'Mohamed', 'محمد → ' + N.translit('محمد'));
  ok(N.translit('أحمد') === 'Ahmed', 'أحمد → ' + N.translit('أحمد'));
  ok(N.translit('عبدالرحمن') === 'Abdelrahman', 'عبدالرحمن → ' + N.translit('عبدالرحمن'));
});

t('UJ-I18N-4: الاسم المركب بيتحول كلمة كلمة', () => {
  ok(N.translit('محمد أحمد') === 'Mohamed Ahmed', 'الناتج: ' + N.translit('محمد أحمد'));
});

t('UJ-I18N-4: نفس الاسم = نفس الناتج (حتمي، مش تخمين في كل مرة)', () => {
  const a = N.translit('شركة النيل للنقل');
  const b = N.translit('شركة النيل للنقل');
  ok(a === b, 'ناتجين مختلفين: ' + a + ' / ' + b);
  ok(/[A-Za-z]/.test(a), 'مفيش حروف لاتينية: ' + a);
});

t('UJ-I18N-4: الاسم الإنجليزي المحفوظ بياخد الأولوية على العربي', () => {
  ok(N.disp({ name: 'محمد', name_en: 'Mohamed Ali', name_ar: 'محمد' }, 'en') === 'Mohamed Ali', 'en: ' + N.disp({ name: 'محمد', name_en: 'Mohamed Ali', name_ar: 'محمد' }, 'en'));
  ok(N.disp({ name: 'محمد', name_en: 'Mohamed Ali', name_ar: 'محمد' }, 'ar') === 'محمد', 'ar: ' + N.disp({ name: 'محمد', name_en: 'Mohamed Ali', name_ar: 'محمد' }, 'ar'));
});

t('UJ-I18N-4: مفيش إنجليزي مُختلَق لما مفيش اسم إنجليزي محفوظ', () => {
  const r = N.disp({ name: 'محمد', name_ar: 'محمد' }, 'en');
  ok(r === 'محمد', 'الاسم الأصلي اتغيّر أو اتولّد: ' + r);
});

console.log('\nuj-i18n-4: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
