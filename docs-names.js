'use strict';
// INFRA-ENFORCE-CONFLICT (2026-12-22): أسماء مستندات المركبة ومقارنتها — وحدة مستقلة بدون db عشان تتختبر لوحدها.
// السبب: الاعتماد كان بيطلب «ترخيص» والمرفوع مسجّل «رخصة عربية» (نفس الورقة باسمين) → اعتماد مقفول غلط.

// الإعداد القديم كان يسمّي الرخصة «ترخيص» — نوحّد الاسم على ما هو مسجل في المرفقات
const ALIAS = { 'ترخيص': 'رخصة عربية', 'رخصة عربية': 'رخصة عربية', 'رخصة العربية': 'رخصة عربية', 'التأمين': 'التأمين' };
const DEFAULT_REQUIRED = ['رخصة عربية'];

function canonKind(k) { const s = String(k == null ? '' : k).trim(); return ALIAS[s] || s; }

function missingDocs(required, haveKinds) {
  const have = new Set((haveKinds || []).map(canonKind).filter(Boolean));
  const out = [];
  for (const k of (required || [])) { const c = canonKind(k); if (c && !have.has(c) && out.indexOf(c) < 0) out.push(c); }
  return out;
}

// المطلوب لنوع مركبة معيّن من خريطة الإعدادات (بأسماء موحّدة، بدون تكرار)
function requiredFrom(map, type) {
  const m = (map && typeof map === 'object') ? map : {};
  const raw = m[String(type || '')] || m['*'] || DEFAULT_REQUIRED;
  const list = Array.isArray(raw) ? raw : DEFAULT_REQUIRED;
  const out = [];
  for (const k of list) { const c = canonKind(k); if (c && out.indexOf(c) < 0) out.push(c); }
  return out.length ? out : DEFAULT_REQUIRED;
}

module.exports = { ALIAS, DEFAULT_REQUIRED, canonKind, missingDocs, requiredFrom };
