'use strict';
// routeperms.js — سجل صلاحيات المسارات (بند «الصلاحيات مقفولة افتراضيًا»)
//
// ⚠️ ده مش بديل perms.js. perms.js هو نظام الصلاحيات القائم (perm_grant · view/edit/approve · «الشاشة غير
// المسجلة = مقفولة»). الملف ده بيغطي الناقصة: **ربط كل مسار API بصلاحية معلنة**.
//
// القاعدة (2026-12-31): **الافتراضي منع.**
//   • مسار في REGISTRY ⇒ يُسمح بس للأدوار المعلنة.
//   • مسار في PENDING (routeperms.pending.json) ⇒ مسموح مؤقتًا + يتسجل routeperm_pending.
//     دي قايمة استثناءات مكتوبة (٣٥٨ مسار) بتيجي من الكود قبل البوابة — **بتقل، مبتزيدش**.
//   • مسار في PUBLIC ⇒ مفتوح بطبيعته (دخول · صحة · نسخة · عرض عام).
//   • أي مسار تاني ⇒ **رفض**.
//
// ما بيحمّلش db — عشان اختبار الـCI يشتغل من غيره.
// ⚠️ routeperms.pending.json هو الاستثناء الوحيد: أي مسار جديد مش فيه ومش في REGISTRY ⇒ مرفوض.

const fs = require('node:fs');
const path = require('node:path');

// مسارات مفتوحة بطبيعتها. القايمة دي هي الاستثناء العام الوحيد.
const PUBLIC = [
  '/api/login', '/api/logout', '/api/health', '/api/version', '/api/meta', '/api/public',
  '/api/auth/otp', '/api/portal', '/api/notify', '/api/chat', '/api/legal', '/api/links',
  '/api/account-deletion-self', '/api/devicepos', '/api/places',
];

// السجل — بيتبني تدريجيًا بالمراجعة.
const REGISTRY = Object.create(null);

let _pending = null;
function pendingSet() {
  if (_pending) return _pending;
  try {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'routeperms.pending.json'), 'utf8'));
    _pending = new Set(j.routes || []);
  } catch (e) { _pending = new Set(); }
  return _pending;
}

function norm(pathname) {
  const s = String(pathname || '').split('?')[0];
  return s.length > 1 && s.endsWith('/') ? s.slice(0, -1) : s;
}

function isPublic(pathname) {
  const p = norm(pathname);
  return PUBLIC.some((x) => p === x || p.startsWith(x + '/'));
}

function lookup(pathname) {
  const p = norm(pathname);
  if (REGISTRY[p]) return { rule: REGISTRY[p], key: p };
  const parts = p.split('/').filter(Boolean);
  for (let i = parts.length; i > 0; i--) {
    const k = '/' + parts.slice(0, i).join('/');
    if (REGISTRY[k]) return { rule: REGISTRY[k], key: k };
  }
  return null;
}

function allows(rule, u) {
  if (!rule || !u) return false;
  if (Array.isArray(rule.roles)) return rule.roles.includes(String(u.role || ''));
  return false;
}

// decide — { mapped, allow, mode, reason }. مفيش رمي استثناء: القرار للمتصل.
function decide(pathname, u) {
  if (isPublic(pathname)) return { mapped: true, allow: true, reason: 'public' };
  const hit = lookup(pathname);
  if (hit) return { mapped: true, allow: allows(hit.rule, u), reason: allows(hit.rule, u) ? 'declared' : 'role_denied', key: hit.key };
  if (pendingSet().has(norm(pathname))) return { mapped: false, allow: true, reason: 'pending' };
  return { mapped: false, allow: false, reason: 'unmapped_denied' };
}

module.exports = { REGISTRY, PUBLIC, decide, isPublic, lookup, allows, pendingSet };
