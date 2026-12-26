'use strict';
// ============================================================================
// PROD-TERMS-NO-ADDRESS — مفيش فاصل معلّق في الفوتر لما عنوان الشركة فاضي
//   العيب: صفحة /terms كانت بتطلع «البري.  · حذف الحساب» — فاصل « · » وحده بعد ما
//   بلوك العنوان بيتشال، فالصفحة بتقول للزائر «فيه حاجة ناقصة هنا».
//   القياس سلوكي: ناتج legaladdr.fill بالحرف — عدد الفواصل المعلّقة ومكان العنوان.
//   الإصلاح: 11ec9bd4 · الأب: 11ec9bd4^
//   node test/prod-terms-no-address.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('termsaddr-');
const L = require('../legaladdr');
let pass = 0, fail = 0;
const CODE = 'PROD-TERMS-NO-ADDRESS';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); }
};
// فوتر صفحة الشروط زي ما هو مكتوب: العنوان بين فاصلين
const TPL = '<footer><p>© ديزل للنقل البري. __ADDR__ · حذف الحساب · الخصوصية</p></footer>';
const TPL2 = '<footer><p>ديزل للنقل البري · __ADDR__ · حذف الحساب</p></footer>';
try {
  const empty = L.fill(TPL, '', '');
  ok('مفيش فاصل « · » معلّق بعد العنوان الفاضي', !/·\s*·/.test(empty) && !/\.\s*·/.test(empty), empty);
  ok('والجملة بقت نضيفة: «البري. حذف الحساب · الخصوصية»', /البري\.\s*حذف الحساب · الخصوصية/.test(empty), empty);
  ok('ومفيش __ADDR__ ظاهر للزائر', !/__ADDR__/.test(empty), empty);
  const empty2 = L.fill(TPL2, '', '');
  ok('وفاصل قبل العنوان بيتشال كمان (· __ADDR__)', /ديزل للنقل البري · حذف الحساب/.test(empty2) && (empty2.match(/·/g) || []).length === 1, empty2);
  const withAddr = L.fill(TPL, '١٢ شارع الجيزة، القاهرة', '');
  ok('ولو فيه عنوان، الفاصل بيفضل والعنوان بيتحط', /١٢ شارع الجيزة، القاهرة · حذف الحساب/.test(withAddr), withAddr);
} catch (e) { ok('legaladdr.fill بتشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
