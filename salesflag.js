'use strict';
// ============================================================================
// salesflag.js — فلاج فتح دور المبيعات (أمر محمد ١٨ ديسمبر)
//
// الدورين sales و sales_mgr موجودين في قايمة الأدوار بصلاحياتهم الكاملة،
// بس مقفولين بمفتاح إعداد واحد: sales_enabled.
//   • مقفول (الافتراضي): الدورين مش بيظهروا في قايمة اختيار الأدوار، ومش بيتسندوا
//     لحساب جديد، والليدز الجديدة بتروح للأدمن زي دلوقتي، وإشعارات الليدز
//     مش بتروح للمبيعات.
//   • مفتوح: الليدز بتروح للمبيعات (مدير مبيعات ← سيلز ← أدمن) والدور يبقى قابل للاختيار.
// الفتح من شاشة الإعدادات، أدمن بس، وكل تغيير مسجّل في التدقيق بمين وامتى.
// الموديول ده قراءة بس — الكتابة الوحيدة بتحصل من salesflag.set() اللي بتسجّل تدقيق.
// ============================================================================
const D = require('./db');
const ROLES = require('./roles');

const KEY = 'sales_enabled';
const SALES_ROLES = ['sales', 'sales_mgr'];

// الفلاج: مفيش صف في settings = مقفول. أي قيمة غير واضحة = مقفول (الأمان أولًا).
function enabled() {
  try {
    const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(KEY);
    if (!r) return false;
    let v = r.v;
    try { v = JSON.parse(v); } catch (e) { /* قيمة نصية قديمة */ }
    if (v === true || v === 1) return true;
    const s = String(v == null ? '' : v).trim().toLowerCase();
    return s === '1' || s === 'true' || s === 'on' || s === 'yes';
  } catch (e) { return false; }
}

// الفتح/الإغلاق: بيتنادى من مسار الإعدادات بعد فحص إن اللي بيفتح أدمن.
function set(on, actor) {
  const before = enabled();
  D.setSetting(KEY, on ? 1 : 0, actor || 'system');
  const after = enabled();
  if (before !== after) {
    try { D.audit(actor || 'system', after ? 'sales_flag_on' : 'sales_flag_off', 'settings', KEY, { before, after, at: new Date().toISOString() }); } catch (e) { /* التدقيق ما يعطّلش الحفظ */ }
  }
  return { before, after };
}

// الأدوار المقفولة دلوقتي (فاضية لو الفلاج مفتوح)
const gated = () => (enabled() ? [] : SALES_ROLES.slice());
// تختفي من قايمة الاختيار خالص (مش «معطّل — عرض فقط»)
const hiddenRoles = () => gated();
// المعطّلة في شاشة المستخدمين: قايمة roles.js المعتادة + الدورين دول وهما مقفولين
function disabledRoles() {
  const base = ROLES.DISABLED_ROLES.filter((r) => SALES_ROLES.indexOf(r) < 0);
  return base.concat(gated());
}
// هل الدور ده ممنوع يتسند دلوقتي؟
function blocks(role) { return gated().indexOf(ROLES.clean(role)) >= 0; }

// صاحب الليد الجديدة: مفتوح = مدير مبيعات ← سيلز ← أدمن · مقفول = أدمن بس
function leadOwner() {
  const q = (role) => { try { return D.db.prepare("SELECT employee FROM users WHERE active=1 AND COALESCE(review_account,0)=0 AND role=? AND employee IS NOT NULL AND employee<>'' ORDER BY id LIMIT 1").get(role); } catch (e) { return null; } };
  const order = enabled() ? ['sales_mgr', 'sales', 'admin'] : ['admin'];
  for (const r of order) { const x = q(r); if (x && x.employee) return String(x.employee); }
  return null;
}

// مين يستقبل إشعار ليد جديدة
const leadNotifyRoles = () => (enabled() ? ['sales', 'admin', 'executive'] : ['admin', 'executive']);

module.exports = { KEY, SALES_ROLES, enabled, set, gated, hiddenRoles, disabledRoles, blocks, leadOwner, leadNotifyRoles };
