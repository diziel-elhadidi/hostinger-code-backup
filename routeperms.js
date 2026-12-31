'use strict';
// routeperms.js — سجل صلاحيات المسارات (بند «الصلاحيات مقفولة افتراضيًا»)
//
// ⚠️ ده مش بديل perms.js. perms.js هو نظام الصلاحيات القائم (perm_grant · view/edit/approve · «الشاشة غير
// المسجلة = مقفولة»). الملف ده بيغطي الناقصة: **ربط كل مسار API بصلاحية معلنة**.
//
// القاعدة (2026-12-31): **الافتراضي منع.**
//   • مسار في REGISTRY ⇒ يُسمح بس للأدوار المعلنة.
//   • مسار في KNOWN (routeperms.known.json) ⇒ أدواره المستنتجة من الكود، **enforce**.
//   • مسار في PENDING (routeperms.pending.json) ⇒ مسموح مؤقتًا (log) + يتسجل routeperm_pending.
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

let _pending = null, _known = null;
function load(file) {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, file), 'utf8')); } catch (e) { return {}; }
}
function pendingSet() { if (!_pending) _pending = new Set(load('routeperms.pending.json').routes || []); return _pending; }
function knownMap() { if (!_known) _known = load('routeperms.known.json').routes || {}; return _known; }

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
// تلات درجات (2026-12-31): معلن ⇒ منع · مستنتج من الكود ⇒ منع · غير معروف ⇒ log · جديد ⇒ منع.
function decide(pathname, u) {
  const p = norm(pathname);
  if (isPublic(p)) return { mapped: true, allow: true, reason: 'public' };
  const hit = lookup(p);
  if (hit) { const a = allows(hit.rule, u); return { mapped: true, allow: a, reason: a ? 'declared' : 'role_denied', key: hit.key }; }
  const km = knownMap();
  if (km[p]) { const okRole = !!u && km[p].includes(String(u.role || '')); return { mapped: true, allow: okRole, reason: okRole ? 'known' : 'known_role_denied', roles: km[p] }; }
  if (pendingSet().has(p)) return { mapped: false, allow: true, reason: 'pending_log' };
  return { mapped: false, allow: false, reason: 'unmapped_denied' };
}

module.exports = { REGISTRY, PUBLIC, decide, isPublic, lookup, allows, pendingSet, knownMap };
