'use strict';
// 2026-12-17 (قرار محمد عبر main بعد حادثة المسح): مفيش أي مسح تلقائي لبيانات.
// أي جدولة بتمسح صفوف شغل لازم تعدي من هنا. الافتراضي مقفول، والفتح بإعداد واحد صريح:
//   settings.auto_delete = 1   (بيتكتب بأمر من محمد بس)
// لو الإعداد مش موجود أو أي قيمة تانية، الدالة بترجع false.
const D = require('./db');
function allowed() {
  try { const v = (D.getSettings() || {}).auto_delete; return v === 1 || v === true || v === '1'; } catch (e) { return false; }
}
module.exports = { allowed };
