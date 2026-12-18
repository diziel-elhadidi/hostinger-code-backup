'use strict';
// حماية الرقم القومي المؤقت (بند محمد 2026-12-09 عبر Main): الأرقام المولّدة للصفوف الناقصة بتتعلّم
// بـid_is_placeholder=1 ومسموح تظهر في شاشات التشغيل بس، ممنوعة في أي مستند رسمي أو طباعة.
// البيئة: تيست وحدها تسمح بمرور الرقم المؤقت في فحوص الاعتماد/البوابة. أما برود فلا.
const IS_TEST = /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));
const allowsPlaceholder = () => IS_TEST;
const isPh = (row) => !!(row && (row.id_is_placeholder === 1 || row.id_is_placeholder === true));
// لأي مستند رسمي: المؤقت بيطلع فاضي، والحقيقي بيطلع زي ما هو
const official = (row) => (isPh(row) ? '' : String((row && row.national_id) || ''));
// للعرض في الشاشات: بيبان إنه مؤقت بدل ما يبان رقم حقيقي
const shown = (row) => (isPh(row) ? 'مؤقت — قيد الاستكمال' : String((row && row.national_id) || ''));
module.exports = { isPh, official, shown, IS_TEST, allowsPlaceholder };
