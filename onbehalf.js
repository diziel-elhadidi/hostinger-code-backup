'use strict';
// ============================================================================
// ONBEHALF-ORDER (بند #٦٤) — طلب نقل بيعمله موظف ديزل باسم عميل.
//   القاعدة (main، ٢ يناير ٢٠٢٧): الموظف اللي بيعمل طلب بالنيابة **مش بياخد صلاحيات العميل**.
//   فالطلب بيتسجل صريح: مين عمله (created_by) وباسم مين (on_behalf_of)، وبيفضل على العميل
//   يوافق على شروطه ويختار التحصيل — أو الموظف يعملها بالنيابة بتسجيل صريح والعميل يشوفها.
//   الموديول ده مسؤول عن: مين مسموح له · العميل المستهدف · الأثر المكتوب. مش بينشئ الطلب بنفسه
//   (الإنشاء بيمشي في نفس مسار portal/requests عشان يدخل نفس الطابور: تسعير + تأكيدين).
// ============================================================================
const D = require('./db');

// الأدوار المسموح لها افتراضيًا — إعداد واحد في settings يقدر يغيّرها: onbehalf_roles
const DEFAULT_ROLES = ['sales', 'ops', 'admin'];
// أدوار الموظفين في النظام (العميل والشريك مش منهم — دول أطراف برّه)
const STAFF_ROLES = new Set(['admin', 'executive', 'sales', 'ops', 'operations', 'ops_mgr', 'sales_mgr', 'accountant', 'acc_mgr', 'fin_mgr', 'data', 'reviewer', 'reports']);

function roles() {
  let v = null;
  try { v = (D.getSettings() || {}).onbehalf_roles; } catch (e) { v = null; }
  if (Array.isArray(v) && v.length) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return v.split(',').map((x) => x.trim()).filter(Boolean);
  return DEFAULT_ROLES.slice();
}

function can(u) {
  if (!u) return false;
  const r = String(u.role || '').trim();
  if (!STAFF_ROLES.has(r)) return false;          // عميل/سواق/وكيل/مزود خدمة: لأ
  return roles().includes(r);
}

// العميل المستهدف: لازم طرف موجود ونوعه عميل
function targetParty(code) {
  const c = String(code == null ? '' : code).trim();
  if (!c) return { ok: false, error: 'اكتب كود العميل اللي الطلب باسمه.' };
  let p = null;
  try { p = D.getRow('parties', c); } catch (e) { p = null; }
  if (!p) return { ok: false, error: 'العميل غير موجود: ' + c };
  if (!/عميل/.test(String(p.type || ''))) return { ok: false, error: 'الطرف ' + c + ' مش عميل (' + (p.type || 'بدون نوع') + ').' };
  if (String(p.status || '').includes('موقوف')) return { ok: false, error: 'حساب العميل ' + c + ' موقوف.' };
  return { ok: true, party: p };
}

// الأثر المكتوب — ظاهر للعميل في ملاحظات الطلب
function auditLine(u, clientCode) {
  const who = (u && (u.name || u.username)) || 'موظف';
  return 'بالنيابة عن العميل ' + clientCode + ' — سجّله ' + who + (u && u.username ? ' (' + u.username + ')' : '');
}

// بتحط الأعمدة اللي موجودة فعلًا في الجدول، وبترجّع اللي اتحط
function stamp(out, u, clientCode, cols) {
  const has = (k) => !cols || (typeof cols.has === 'function' ? cols.has(k) : true);
  const put = [];
  if (has('created_by')) { out.created_by = u.username; put.push('created_by'); }
  if (has('on_behalf_of')) { out.on_behalf_of = clientCode; put.push('on_behalf_of'); }
  const line = auditLine(u, clientCode);
  if (has('notes')) {
    out.notes = [String(out.notes || '').trim(), line].filter(Boolean).join(' · ').slice(0, 2000);
    put.push('notes');
  }
  return put;
}

module.exports = { DEFAULT_ROLES, roles, can, targetParty, auditLine, stamp };
