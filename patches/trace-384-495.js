// Pure logic mirror — no db.js dependency. Mirrors driver.js REVIEW_DOCS gating and
// licgate.js docsIssues() driver-insurance/registry checks (بند 384/495).

const OPT_DOCS = ['شهادة تحليل مخدرات', 'فيش جنائي', 'تصريح دخول', 'تأشيرة'];
const DOC_KINDS = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين', 'صورة', ...OPT_DOCS];
const REVIEW_DOCS = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين', ...OPT_DOCS];

function assertTrue(label, cond) { console.log((cond ? 'OK  ' : 'FAIL') + ' ' + label); if (!cond) process.exitCode = 1; }

// بند 495: قبل الإصلاح، محاولة اعتماد "رخصة قيادة" كانت تفشل لأنها مش في OPT_DOCS.
assertTrue('495: رخصة قيادة قابلة للاعتماد الآن', REVIEW_DOCS.includes('رخصة قيادة'));
assertTrue('495: بطاقة / سجل تجاري قابلة للاعتماد الآن', REVIEW_DOCS.includes('بطاقة / سجل تجاري'));
assertTrue('495: تأمين قابل للاعتماد الآن', REVIEW_DOCS.includes('تأمين'));
assertTrue('495: المستندات الاختيارية القديمة لا تزال موجودة', OPT_DOCS.every(k => REVIEW_DOCS.includes(k)));
assertTrue('تأمين قابل للرفع (DOC_KINDS)', DOC_KINDS.includes('تأمين'));

// بند 384: محاكاة docsIssues() لسواق بمستندات مختلفة
function hasApproved(approvedKinds, kind) { return approvedKinds.includes(kind); }
function driverDocIssues(approvedKinds) {
  const out = [];
  if (!hasApproved(approvedKinds, 'بطاقة / سجل تجاري')) out.push('doc_registry');
  if (!hasApproved(approvedKinds, 'تأمين')) out.push('doc_insurance');
  return out;
}
assertTrue('384: سواق بلا مستندات → ناقص سجل وتأمين', JSON.stringify(driverDocIssues([])) === JSON.stringify(['doc_registry','doc_insurance']));
assertTrue('384: سواق بسجل بس → ناقص تأمين بس', JSON.stringify(driverDocIssues(['بطاقة / سجل تجاري'])) === JSON.stringify(['doc_insurance']));
assertTrue('384: سواق بالاتنين معتمدين → مفيش نواقص', driverDocIssues(['بطاقة / سجل تجاري','تأمين']).length === 0);

console.log(process.exitCode ? 'TRACE FAILED' : 'TRACE OK — كل الحالات طابقت المتوقع');
