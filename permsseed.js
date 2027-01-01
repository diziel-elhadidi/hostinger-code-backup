'use strict';
// ============================================================================
// permsseed.js — زرع `caps` من قوايم الأدوار الموجودة (قرار main ١ يناير ٢٠٢٧)
//
// الهدف: **مصدر واحد** بدل ٣٨٤ مقارنة دور، **من غير أي تغيير في السلوك**.
// الخطوة الأولى (الملف ده): كل قايمة أدوار مكتوبة في الكود تتحوّل صفوف منح حقيقية
// في `caps` — نفس الأشخاص، نفس القدرات. صفر تغيير للمستخدم.
//
// القاعدة: المصدر هو القايمة الأصلية نفسها (require للملف وقراءة الثابت منه)، مش نسخة
// مكتوبة هنا. لو القايمة اتغيّرت في مكانها، الزرع بيتبعها.
//
// مفيش كتابة على برود من هنا: الدالة `plan()` بترجّع الصفوف بس، والـ`apply(db)` هي
// اللي بتكتب — واللي بيشغّلها هو وكيل النشر على قاعدة برود.
// ============================================================================

// cap ⇒ مصدر القايمة. كل سطر: { cap, file, name, note }
//   file = الملف اللي فيه القايمة · name = اسم الثابت جواه
const SOURCES = [
  { cap: 'credit_terms', file: './creditterms', name: 'DEFAULT_ROLES', note: 'آجل/قسط' },
  { cap: 'fin:read', file: './partners', name: 'FIN_ROLES', note: 'قراءة الماليات (شركاء)' },
  { cap: 'fin:read', file: './governance', name: 'FIN_ROLES', note: 'قراءة الماليات (حوكمة)' },
  { cap: 'fin:write', file: './partners', name: 'WRITE_ROLES', note: 'كتابة الماليات' },
  { cap: 'fin:approve', file: './governance', name: 'APPROVE_ROLES', note: 'الاعتماد المالي' },
  { cap: 'fin:publish', file: './governance', name: 'PUBLISH_ROLES', note: 'النشر' },
  { cap: 'ops:close', file: './aiclose', name: 'ROLES', note: 'الإغلاق الآلي' },
  { cap: 'otp:privileged', file: './otp', name: 'PRIV_ROLES', note: 'الأرقام السرية' },
  { cap: 'opsarchive:admin', file: './opsarchive', name: 'ADMIN_ROLES', note: 'أرشيف العمليات' },
  { cap: 'weigh:match', file: './weighmatch', name: 'OPS_ROLES', note: 'مطابقة الوزن' },
  { cap: 'lic:enter', file: './licinput', name: 'ENTER_ROLES', note: 'إدخال التراخيص' },
  { cap: 'lic:approve', file: './licinput', name: 'APPROVE_ROLES', note: 'اعتماد التراخيص' },
  { cap: 'contactlog:use', file: './contactlog', name: 'ROLES', note: 'سجل التواصل' },
];

function clean(r) {
  return String(r == null ? '' : r).trim().toLowerCase()
    .replace(/[\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\s\-]+/g, '_');
}

// قراءة القايمة من مكانها — لو الملف/الثابت مش موجود، السطر بيتخطى ويظهر في missing
function readList(src) {
  try {
    const m = require(src.file);
    const v = m && m[src.name];
    if (Array.isArray(v) && v.length) return v.map(clean);
  } catch (e) { /* الملف مش مقروء */ }
  return null;
}

// cap ⇒ [roles]
function capRoles() {
  const map = new Map(); const missing = [];
  for (const s of SOURCES) {
    const l = readList(s);
    if (!l) { missing.push(s.file + '.' + s.name); continue; }
    const cur = map.get(s.cap) || new Set();
    for (const r of l) cur.add(r);
    map.set(s.cap, cur);
  }
  const out = {};
  for (const [k, v] of map) out[k] = Array.from(v).sort();
  return { caps: out, missing };
}

// الدور الأساسي للمستخدم — نفس تطبيع roles.js (مش تطبيع تاني)
function baseRole(u) {
  try { const v = require('./roles').view(u); return clean((v && v.role) || (u && u.role)); } catch (e) { return clean(u && u.role); }
}

// الصفوف المطلوبة: [{subject, cap, note}]
//   users = [{username, role}] — من جدول users
function plan(users) {
  const { caps, missing } = capRoles();
  const rows = [];
  for (const u of (users || [])) {
    const name = String((u && u.username) || '').trim().toLowerCase();
    if (!name) continue;
    // القوايم مكتوبة بأسماء مختلفة: بعضها أساسي (operations) وبعضها مدير قسم (ops_mgr).
    // roles.view() بيطبّع لاسم أساسي، فالمقارنة بالشكلين — وإلا مدير القسم بيقع من القايمة.
    const raw = clean(u && u.role);
    const r = baseRole(u);
    for (const cap of Object.keys(caps)) {
      const hit = caps[cap].indexOf(r) >= 0 || (raw && caps[cap].indexOf(raw) >= 0);
      if (hit) rows.push({ subject: name, cap, role: r || raw, note: 'زرع من قوايم الأدوار' });
    }
  }
  return { rows, caps, missing };
}

// الكتابة — idempotent: صف موجود غير مسحوب ومش منتهي ما بيتكررش
function apply(db, users, by) {
  const { rows, missing } = plan(users);
  const now = new Date().toISOString();
  const sel = db.prepare("SELECT 1 FROM caps WHERE subject=? AND cap=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) LIMIT 1");
  const ins = db.prepare('INSERT INTO caps(subject,cap,granted_by,granted_at,expires_at,note) VALUES(?,?,?,?,?,?)');
  let added = 0, skipped = 0;
  for (const r of rows) {
    if (sel.get(r.subject, r.cap, now)) { skipped++; continue; }
    ins.run(r.subject, r.cap, by || 'seed:roles', now, null, r.note);
    added++;
  }
  return { added, skipped, missing, planned: rows.length };
}

module.exports = { SOURCES, clean, capRoles, baseRole, plan, apply };
