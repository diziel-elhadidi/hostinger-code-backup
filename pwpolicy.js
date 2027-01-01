'use strict';
// ============================================================================
// pwpolicy.js — سياسة طول كلمة المرور من الإعدادات (قرار محمد ٢٥٧٩٢٩٧٣٩ · ٢٦ ديسمبر ٢٠٢٦)
//   DEF-PWPOLICY-6-12 (١ يناير ٢٠٢٧، أمر محمد عبر main): المستخدم العادي ٦ · الموظف ١٢.
//   القيم القديمة (٨/١٦) كانت أضعف من القرار وماشية على الخط كافتراضي لكل حساب جديد.
//   الأرقام من settings.password_policy — مش ثابتة في الكود. الافتراضي لو الإعداد غايب.
// ============================================================================
const D = require('./db');

const DEFAULTS = { partner: 6, staff: 12 };   // DEF-PWPOLICY-6-12: قرار محمد (٦ للمستخدم العادي · ١٢ للموظف)
const PARTNER_KINDS = ['client', 'driver', 'agent', 'supplier', 'owner'];

function cfg() {
  let v = null;
  try { v = (D.getSettings() || {}).password_policy; } catch (e) { v = null; }
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }
  const o = (v && typeof v === 'object') ? v : {};
  const num = (x, d) => { const n = Math.trunc(+x); return (Number.isFinite(n) && n >= 6 && n <= 128) ? n : d; };
  return { partner: num(o.partner, DEFAULTS.partner), staff: num(o.staff, DEFAULTS.staff) };
}

// side: 'partner' | 'staff' — أو kind/role والموديول بيحوّلها
function sideOf(kindOrRole) {
  const k = String(kindOrRole || '').trim();
  if (!k) return 'staff';
  if (PARTNER_KINDS.indexOf(k) >= 0) return 'partner';
  return 'staff';
}

function minFor(kindOrRole) { return cfg()[sideOf(kindOrRole)]; }

// بيرمي bad برسالة فيها الرقم الصح لنوع الحساب ده
function assert(pw, kindOrRole, bad) {
  const n = minFor(kindOrRole);
  if (String(pw || '').length < n) throw bad('كلمة المرور ' + n + ' حرف على الأقل');
  return true;
}

module.exports = { DEFAULTS, cfg, minFor, assert, sideOf };
