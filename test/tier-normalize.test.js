'use strict';
// test/tier-normalize.test.js — تطبيع تصنيف كبار العملاء (TIER-ARABIC-VS-LATIN)
//   node test/tier-normalize.test.js
//
// الحقل parties.tier نص حر: حد بيكتب A وحد بيكتب أ. التطبيع عند المقارنة مش في الداتا،
// عشان أول واحد يكتب 'أ' تاني (شاشة/استيراد/API) ما يرجّعش العيب.
const path = require('node:path');
const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata-tiernorm');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test',
    stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const KA = require('../keyaccounts');
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const eq = (a, b, m) => { if (String(a) !== String(b)) throw new Error((m || '') + ' — متوقع ' + b + ' · طلع ' + a); };
const N = KA.normTier;

t('normTier مصدّرة', () => { if (typeof N !== 'function') throw new Error('normTier مش مصدّرة'); });
t('اللاتيني بيفضل لاتيني (A/B/C)', () => { eq(N('A'), 'A'); eq(N('b'), 'B'); eq(N('C'), 'C'); });
t('العربي بيتحوّل للاتيني (أ ⇒ A)', () => { eq(N('أ'), 'A'); eq(N('ا'), 'A'); eq(N('إ'), 'A'); eq(N('آ'), 'A'); });
t('حروف عربية تانية بتفضل زي ما هي (مفيش تحويل بلا دليل)', () => { eq(N('ب'), 'ب'); eq(N('ج'), 'ج'); });
t('المسافات والتشكيل والتطويل بتتشال', () => { eq(N('  أ  '), 'A'); eq(N('أَ'), 'A'); eq(N('Aـ'), 'A'); });
t('الفاضي وnull بيرجعوا null مش نص فاضي', () => { eq(N(''), 'null'); eq(N(null), 'null'); eq(N(undefined), 'null'); eq(N('   '), 'null'); });
t('قيمة مش معروفة بتفضل زي ما هي (مش بتتحوّل لـA)', () => { eq(N('VIP'), 'VIP'); eq(N('Z'), 'Z'); });
t('RANK بيقبل العربي بعد التطبيع', () => {
  const rank = (v) => KA.RANK[N(v)] || 9;
  eq(rank('أ'), 1, 'أ ⇒ rank 1');
  eq(rank('A'), 1, 'A ⇒ rank 1');
  eq(rank('ب'), 9, 'ب ⇒ 9 (مش متحوّل)');
  eq(rank('ج'), 9, 'ج ⇒ 9 (مش متحوّل)');
  eq(rank('VIP'), 9, 'غير معروف ⇒ 9');
});
console.log('\n' + (fail ? '✗' : '✓') + ' TIER-NORMALIZE: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
