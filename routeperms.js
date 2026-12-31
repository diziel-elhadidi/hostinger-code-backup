'use strict';
// routeperms.js — سجل صلاحيات المسارات (بند «الصلاحيات مقفولة افتراضيًا»)
//
// ⚠️ ده مش بديل perms.js. perms.js هو نظام الصلاحيات القائم (perm_grant · view/edit/approve · «الشاشة غير
// المسجلة = مقفولة»). الملف ده بيغطي الحاجة الناقصة: **ربط كل مسار API بصلاحية معلنة**، عشان أي مسار جديد
// ما يبقاش مفتوح في السكوت.
//
//   • أي مسار مش معلن هنا ⇒ 403 في وضع enforce، وlog في وضع log.
//   • الشكل: '/api/<group>[/<sub>]': { roles: [...] }  أو  { screen: '<screen>', action: 'view'|'edit'|'approve' }
//   • الأدوار الفعلية بعد التحويل (sales_mgr ⇒ sales …) — roles.js:7
//   • الاستثناءات العامة تتكتب صريحة في PUBLIC — مفيش استثناء مخفي.
//
// مرحلي: PERM_ENFORCE = 'log' (افتراضي) | 'enforce'. الرجوع سطر واحد، ومفيش نشر.
// ⚠️ متفعّلش enforce والسجل فاضي: كل مسار غير معلن هيبقى 403. enforce بعد ما REGISTRY يتعبّى، مش قبله.
// ملاحظة: الملف ده **ما بيحمّلش db** — عشان يقدر يستخدمه اختبار الـCI من غير ما يفتح قاعدة.

const MODE = () => String(process.env.PERM_ENFORCE || 'log').toLowerCase() === 'enforce';

// مسارات مفتوحة بطبيعتها (دخول · صحة · نسخة · عرض عام). القايمة دي هي الاستثناء الوحيد.
const PUBLIC = [
  '/api/login', '/api/logout', '/api/health', '/api/version', '/api/meta', '/api/public',
  '/api/auth/otp', '/api/portal', '/api/notify', '/api/chat', '/api/legal', '/api/links',
  '/api/account-deletion-self', '/api/devicepos', '/api/places',
];

// السجل — بيتبني تدريجيًا. الفاضي هنا معناه: كل حاجة لسه في الـbaseline (log فقط).
const REGISTRY = Object.create(null);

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

// decide — بيرجع { mapped, allow, mode }. مفيش رمي استثناء هنا: القرار للمتصل.
function decide(pathname, u) {
  const mode = MODE() ? 'enforce' : 'log';
  if (isPublic(pathname)) return { mapped: true, allow: true, mode, public: true };
  const hit = lookup(pathname);
  if (!hit) return { mapped: false, allow: !MODE(), mode };
  return { mapped: true, allow: allows(hit.rule, u), mode };
}

module.exports = { REGISTRY, PUBLIC, decide, isPublic, lookup, allows, MODE };
