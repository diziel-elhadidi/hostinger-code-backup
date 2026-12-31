'use strict';
// ============================================================================
// ADDRESS-CLEANUP-DONE (بند 867) — العنوان الفاضي مايسيبش أثر في النص القانوني
//   node test/address-empty-no-artifact.test.js
//
// العيب اللي بيقيسه: legaladdr كان بيشيل __ADDR__ ويسيب الفاصل المعلّق حواليه،
//   فالنص بيطلع فيه « · » أو «.  .» أو كلمة «مصر» لوحدها في سطر.
// الفحص سلوكي: بينادي الدالة الحقيقية (legaladdr.fill) على قوالب حقيقية،
//   ويتأكد إن الحاجة اللي بتتطبع للعميل نضيفة — مش إن الملف فيه regex معيّن.
// ============================================================================
const path = require('node:path');
const assert = require('node:assert');

const ROOT = path.join(__dirname, '..');
const LA = require(path.join(ROOT, 'legaladdr'));

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('ok   - ' + label); pass++; } catch (e) { console.log('FAIL - ' + label + ' — ' + e.message); fail++; } };

// قوالب مطابقة لأشكال الاستخدام الحقيقية (فوتر /terms، ترويسة عقد، سطر تواصل)
const FOOTER = 'ديزل للنقل — س.ت __TAX__\n__ADDR_BLOCK_OPEN__العنوان: __ADDR__ · __PHONE_BLOCK_OPEN__ت: __PHONE____PHONE_BLOCK_CLOSE____ADDR_BLOCK_CLOSE__';
const HEADER = 'المقر: __ADDR__\nالرقم الضريبي: __TAX__';
const INLINE = 'يقع مقر الشركة في __ADDR__.';
const PIPE = 'ديزل · __ADDR__ · مصر';

t('عنوان فاضي: مفيش شرطة فاصلة معلّقة في الفوتر', () => {
  const out = LA.fill(FOOTER, '', '');
  assert(!/·\s*·/.test(out), 'فاصل مكرر: ' + JSON.stringify(out));
  assert(!/العنوان:\s*·/.test(out), 'العنوان سايب فاصلة: ' + JSON.stringify(out));
});

t('عنوان فاضي: مفيش نقطتين متتاليتين في نص فيه __ADDR__ بين نقطتين', () => {
  const out = LA.fill(INLINE, '', '');
  assert(!/\.\s*\./.test(out), 'نقطتين متتاليتين: ' + JSON.stringify(out));
  assert(out.indexOf('__ADDR__') < 0, 'العلامة نفسها سايبة: ' + JSON.stringify(out));
});

t('عنوان فاضي: مفيش «مصر» لوحدها في سطر العنوان', () => {
  const out = LA.fill(PIPE, '', '');
  assert(!/^\s*مصر\s*$/m.test(out), 'سطر فيه «مصر» بس: ' + JSON.stringify(out));
  assert(!/·\s*مصر\s*$/.test(out.trim()), 'فاصل معلّق قبل مصر: ' + JSON.stringify(out));
});

t('عنوان فاضي: مفيش أي علامة __ADDR__ ولا بلوك عنوان فاضي في أي قالب', () => {
  for (const tpl of [FOOTER, HEADER, INLINE, PIPE]) {
    const out = LA.fill(tpl, '', '');
    assert(out.indexOf('__ADDR__') < 0, 'علامة سايبة في: ' + JSON.stringify(out));
    assert(out.indexOf('__ADDR_BLOCK_OPEN__') < 0, 'بلوك مفتوح سايب: ' + JSON.stringify(out));
    assert(!/^\s*المقر:\s*$/m.test(out), 'سطر «المقر:» فاضي: ' + JSON.stringify(out));
  }
});

t('عنوان موجود: بيتطبع بالحرف ومفيش علامات سايبة', () => {
  const addr = '١٢ شارع الجلاء، القاهرة';
  const out = LA.fill(HEADER, addr, '');
  assert(out.indexOf(addr) >= 0, 'العنوان مش ظاهر: ' + JSON.stringify(out));
  assert(out.indexOf('__ADDR__') < 0, 'علامة سايبة: ' + JSON.stringify(out));
});

t('تليفون فاضي: بلوك التليفون بيتشال بالكامل (مفيش «ت:» معلّقة)', () => {
  const out = LA.fill(FOOTER, 'القاهرة', '');
  assert(!/ت:\s*(?:·|$)/m.test(out), 'بلوك تليفون فاضي: ' + JSON.stringify(out));
});

t('تليفون موجود: بيتطبع ومفيش علامات سايبة', () => {
  const out = LA.fill(FOOTER, 'القاهرة', '01000000000');
  assert(out.indexOf('01000000000') >= 0, 'التليفون مش ظاهر: ' + JSON.stringify(out));
  assert(out.indexOf('__PHONE') < 0, 'علامة تليفون سايبة: ' + JSON.stringify(out));
});

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
