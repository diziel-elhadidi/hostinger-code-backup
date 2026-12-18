'use strict';

/**
 * termscontent — الشئون القانونية · ديزل
 *
 * فحص نص الشروط قبل النشر. بيمنع إن صفحة الشروط تتنشر وفيها علامة داخلية،
 * أو خانة فاضية، أو مادة ناقصة، أو من غير رقم إصدار وبصمة.
 *
 * منطق خالص: بياخد النص كـ string ويرجّع قايمة مشاكل. مفيش I/O.
 * بيخدم البنود: ١٦٩ (نشر الشروط) · ١٧٢ (إصدار وبصمة) · ١٧٠ (رقم الإصدار على المستند)
 */

const ERR = Object.freeze({
  EMPTY: 'empty_text',
  DRAFT_MARKER: 'draft_marker',
  REVIEW_MARKER: 'review_marker',
  INTERNAL_TAG: 'internal_tag',
  EMPTY_SLOT: 'empty_slot',
  MISSING_SECTION: 'missing_section',
  MISSING_VERSION: 'missing_version',
  MISSING_FINGERPRINT: 'missing_fingerprint',
});

/** علامات داخلية أو بقايا مسودة ممنوعة في نص منشور. */
const FORBIDDEN = Object.freeze([
  { code: ERR.DRAFT_MARKER, re: /مسودة/, label: 'سطر «مسودة»' },
  { code: ERR.REVIEW_MARKER, re: /قيد المراجعة/, label: 'سطر «قيد المراجعة»' },
  { code: ERR.INTERNAL_TAG, re: /\[(مراجعة قانونية|قرار محمد|افتراض|قرار مطلوب)/, label: 'علامة داخلية بين أقواس' },
  { code: ERR.EMPTY_SLOT, re: /\[___|…/, label: 'خانة فاضية' },
]);

/** المواد اللي لازم تكون موجودة في النص المنشور. */
const REQUIRED_SECTIONS = Object.freeze([
  'بيانات الشركة',
  'التعريفات',
  'الطلب وعرض السعر',
  'الأسعار',
  'البوليصة',
  'العطلة',
  'التأمين',
  'المسؤولية',
  'الإلغاء',
  'الشكاوى',
  'القوة القاهرة',
  'الخصوصية',
  'القانون الحاكم',
  'التعديلات',
]);

const VERSION_RE = /إصدار\s*[:：]?\s*[0-9٠-٩]+/;
const FINGERPRINT_RE = /\b[0-9a-f]{64}\b/;

function problem(code, detail) {
  return { code, detail };
}

/**
 * lintTerms(text) -> { ok, problems, counts }
 * counts = عدد المشاكل لكل نوع، مفيدة للتقرير.
 */
function lintTerms(input) {
  const text = typeof input === 'string' ? input : '';
  const problems = [];

  if (text.trim() === '') {
    return { ok: false, problems: [problem(ERR.EMPTY, 'النص فاضي')], counts: { [ERR.EMPTY]: 1 } };
  }

  for (const rule of FORBIDDEN) {
    const matches = text.match(new RegExp(rule.re.source, 'g'));
    if (matches) {
      problems.push(
        problem(rule.code, `${rule.label}: «${matches[0]}» × ${matches.length}`)
      );
    }
  }

  for (const section of REQUIRED_SECTIONS) {
    if (text.indexOf(section) === -1) problems.push(problem(ERR.MISSING_SECTION, section));
  }

  if (!VERSION_RE.test(text)) problems.push(problem(ERR.MISSING_VERSION, 'مفيش رقم إصدار'));
  if (!FINGERPRINT_RE.test(text)) problems.push(problem(ERR.MISSING_FINGERPRINT, 'مفيش بصمة SHA-256'));

  const counts = {};
  for (const p of problems) counts[p.code] = (counts[p.code] || 0) + 1;

  return { ok: problems.length === 0, problems, counts };
}

module.exports = { ERR, FORBIDDEN, REQUIRED_SECTIONS, lintTerms };
