'use strict';
// flags.js — 2026-01-01 (أمر main، بند OWNER-GATE-NEVER-ENFORCES):
// فلاجات الإعدادات كانت بتتقري بـ`=== true`، فأي قيمة مخزّنة كنص ("true" أو "1") كانت بتقفل البوابة بصمت.
// القاعدة هنا: true · 1 · "1" · "true" (بأي حالة حروف) = مفعّل. أي حاجة تانية = مقفول.
function flagOn(v) {
  if (v === true || v === 1) return true;
  if (typeof v === 'string') { const s = v.trim().toLowerCase(); return s === '1' || s === 'true'; }
  return false;
}
module.exports = { flagOn };
