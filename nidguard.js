'use strict';
// حماية الرقم القومي المؤقت (بند محمد 2026-12-09 عبر Main): الأرقام المولّدة للصفوف الناقصة بتتعلّم
// بـid_is_placeholder=1 ومسموح تظهر في شاشات التشغيل بس، ممنوعة في أي مستند رسمي أو طباعة.
// البيئة: تيست وحدها تسمح بمرور الرقم المؤقت في فحوص الاعتماد/البوابة. أما برود فلا.
const IS_TEST = /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));
const allowsPlaceholder = () => IS_TEST;
const isPh = (row) => !!(row && (row.id_is_placeholder === 1 || row.id_is_placeholder === true));
// 2026-12-22 (قرار محمد 222124503 عبر main): المستند الرسمي بيطلع الرقم الكامل لصاحبه أو لجهة رسمية بس.
// صاحب الرقم = نفس المستخدم (party / person_code / code) · أو الأدمن/الـHR. أي حد تاني في نفس المستند = مقنّع.
const official = (row, u) => {
  if (isPh(row)) return '';
  const v = String((row && row.national_id) || '');
  if (!v) return '';
  if (canSeeFull(u)) return v;
  const rc = String((row && row.code) || '');
  const self = !!(u && rc && ((u.party && String(u.party) === rc) || (u.person_code && String(u.person_code) === rc) || (u.code && String(u.code) === rc)));
  return self ? v : mask(v);
};
// للعرض في الشاشات: بيبان إنه مؤقت بدل ما يبان رقم حقيقي
// 2026-12-22 (أمر محمد 222124503 عبر main): الرقم الكامل للأدمن/الـHR بس. أي حد تاني آخر ٤.
// الحارس fail-closed: اللي بيستدعي من غير مستخدم بياخد المقنّع، مش الكامل.
const FULL_ROLES = ['admin', 'executive', 'hr_officer'];
const canSeeFull = (u) => !!(u && (FULL_ROLES.includes(String(u.role || '')) || u.hr_officer || u.owner === true || u.is_super === 1 || u.is_super === true));
const mask = (v) => { const d = String(v == null ? '' : v).replace(/[^0-9]/g, ''); if (!d || d.length <= 4) return v == null ? '' : String(v); return '••••••••••' + d.slice(-4); };
const forDisplay = (v, u) => (canSeeFull(u) ? v : mask(v));
const shown = (row, u) => (isPh(row) ? 'مؤقت — قيد الاستكمال' : forDisplay(String((row && row.national_id) || ''), u));

// DEF-005 (٣١ ديسمبر ٢٠٢٦): قاعدة محمد عبر main — أي قيمة مقنّعة راجعة من الشاشة في أي update
// تتجاهل تمامًا وممنوع تتكتب في القاعدة. الحارس هنا صريح بدل ما نعتمد على فشل التحقق بالصدفة.
const MASK_CH = /[•*\u2022\u25CF]/;
const isMasked = (v) => { const s = String(v == null ? '' : v); return !!s && MASK_CH.test(s); };
// 2027-01-01 (أمر main): stripMasked اتشالت — كانت دالة مصدّرة وصفر نداء. الخصوصية مغطاة
// من ناحية تانية: forDisplay على كل صف خارج (server.js:344) وisMasked على أي قيمة راجعة من الشاشة
// قبل أي كتابة (clientemployees.js:72/95 — DEF-005). الكود الميت بيسأل سؤال غلط كل ما حد يقراه.

module.exports = { isPh, official, shown, mask, forDisplay, canSeeFull, FULL_ROLES, IS_TEST, allowsPlaceholder, isMasked };
