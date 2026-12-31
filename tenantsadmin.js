'use strict';
// tenantsadmin.js — شاشة الشركات عند المالك (قراءة فقط)
//
//   GET /api/tenants  → كل شركة: اسمها ودومينها وترخيصها ومسار بياناتها وحالتها،
//                        + ملخص (كام شركة · كام سارية · كام عليها تحذير).
//
// القيود:
//   • قراءة فقط: مفيش أي كتابة ولا تعديل على أي شركة من هنا.
//   • مالك/تنفيذي بس (admin · executive). أي دور تاني = 403.
//   • البيانات بتيجي من ملفات الشركات ونظام الملفات (tenantadmin) — **مفيش أي استعلام
//     على قاعدة أي شركة**، يعني الشاشة دي ما تقدرش تقرا بيانات شركة بالغلط.

const TA = require('./tenantadmin');

const READ_ROLES = ['admin', 'executive'];

function route(ctx) {
  const { req, res, p, method, u, send, forbid } = ctx;
  if (!p || p[0] !== 'tenants') return false;
  if (method !== 'GET') return false;
  if (!u) { send(res, 401, { error: 'محتاج تسجيل دخول' }); return true; }
  if (!READ_ROLES.includes(String(u.role || ''))) throw forbid('شاشة الشركات للمالك والتنفيذي بس');
  const rows = TA.list();
  const out = { rows, summary: TA.summary(rows), at: new Date().toISOString() };
  send(res, 200, out);
  return true;
}

module.exports = { route, READ_ROLES };
