'use strict';
// cargotext.js — توحيد نص البضاعة الحر (CARGO-FREE-TEXT)
const SYN = { 'بضائع': 'بضاعه', 'اصناف': 'صنف', 'مواد': 'ماده' };
const norm = (s) => String(s == null ? '' : s)
  .replace(/[\u0623\u0625\u0622]/g, 'ا').replace(/\u0629/g, 'ه').replace(/\u0649/g, 'ي')
  .replace(/[\u064B-\u0652]/g, '').replace(/\s+/g, ' ').trim()
  .split(' ').map((w) => SYN[w] || w).join(' ');
function matchKnown(text, names) {
  const t = norm(text);
  if (!t) return null;
  for (const n of (Array.isArray(names) ? names : [])) {
    if (!n) continue;
    if (norm(n.name_ar) === t || norm(n.code) === t) return { code: n.code, name: n.name_ar };
  }
  return null;
}
function canonical(text, names) {
  const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  const hit = matchKnown(raw, names);
  return hit ? hit.name : raw;
}
module.exports = { norm, matchKnown, canonical };
