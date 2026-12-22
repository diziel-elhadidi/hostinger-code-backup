'use strict';
// حماية الرقم القومي المؤقت (بند محمد 2026-12-09 عبر Main): الأرقام المولّدة للصفوف الناقصة بتتعلّم
// بـid_is_placeholder=1 ومسموح تظهر في شاشات التشغيل بس، ممنوعة في أي مستند رسمي أو طباعة.
// البيئة: تيست وحدها تسمح بمرور الرقم المؤقت في فحوص الاعتماد/البوابة. أما برود فلا.
const IS_TEST = /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));
const allowsPlaceholder = () => IS_TEST;
const isPh = (row) => !!(row && (row.id_is_placeholder === 1 || row.id_is_placeholder === true));
// لأي مستند رسمي: المؤقت يخرج فارغًا، والحقيقي يخرج كما هو
const official = (row) => (isPh(row) ? '' : String((row && row.national_id) || ''));
// للعرض في الشاشات: بيبان إنه مؤقت بدل ما يبان رقم حقيقي
// 2026-12-22 (أمر محمد 222124503 عبر main): الرقم الكامل للأدمن/الـHR بس. أي حد تاني آخر ٤.
// الحارس fail-closed: اللي بيستدعي من غير مستخدم بياخد المقنّع، مش الكامل.
const FULL_ROLES = ['admin', 'executive', 'hr_officer'];
const canSeeFull = (u) => !!(u && (FULL_ROLES.includes(String(u.role || '')) || u.hr_officer || u.owner === true || u.is_super === 1 || u.is_super === true));
const mask = (v) => { const d = String(v == null ? '' : v).replace(/[^0-9]/g, ''); if (!d || d.length <= 4) return v == null ? '' : String(v); return '••••••••••' + d.slice(-4); };
const forDisplay = (v, u) => (canSeeFull(u) ? v : mask(v));
const shown = (row, u) => (isPh(row) ? 'مؤقت — قيد الاستكمال' : forDisplay(String((row && row.national_id) || ''), u));
module.exports = { isPh, official, shown, mask, forDisplay, canSeeFull, FULL_ROLES, IS_TEST, allowsPlaceholder };
