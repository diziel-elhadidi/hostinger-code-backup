'use strict';
// ============================================================================
// UJ-LEGAL-ADDR-01 (2026-12-22): استبدال عنوان الشركة في الصفحات القانونية في مكان واحد.
// سبب البند: مسار /account-deletion كان بيبعت الملف خام قبل بلوك الاستبدال، فـ__ADDR__
// ظهر حرفيًا على الصفحة الحية. كل مسار قانوني (terms · privacy · account-deletion · en)
// لازم يعدّي من هنا.
//   fill(html, company_address)
//   - فيه عنوان: العلامات بتتشال والعنوان بيتحط مكان __ADDR__
//   - مفيش عنوان: بلوك العنوان بيتشال بالكامل، وأي «. __ADDR__.» بتبقى «.» — من غير أثر
//   - 2026-12-22 (بند PROD-TERMS-NO-ADDRESS): الفاصل اللي جنب العنوان (· أو |) بيتشال معاه.
//     قبل كده الفوتر كان بيطلع «البري.  · حذف الحساب» — فاصل معلق ومسافتين، وده أسوأ من السكوت
//     لأنه بيقول للزائر «فيه حاجة ناقصة هنا».
// ============================================================================
function fill(htm, address) {
  const s = String(htm == null ? '' : htm);
  const addr = String(address == null ? '' : address).trim();
  if (addr) return s.replace(/__ADDR_BLOCK_OPEN__/g, '').replace(/__ADDR_BLOCK_CLOSE__/g, '').replace(/__ADDR__/g, addr);
  return s
    .replace(/__ADDR_BLOCK_OPEN__[\s\S]*?__ADDR_BLOCK_CLOSE__/g, '')
    .replace(/\.\s*__ADDR__\./g, '.')
    .replace(/\s*[·|•]\s*__ADDR__\s*[·|•]\s*/g, ' · ')
    .replace(/\s*[·|•]\s*__ADDR__/g, '')
    .replace(/__ADDR__\s*[·|•]\s*/g, '')
    .replace(/__ADDR__/g, '');
}
module.exports = { fill };
