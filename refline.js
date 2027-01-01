'use strict';
// refline.js — 2026-12-18 (بند ١٧٠): سطر الإحالة على البوليصة.
// المصدر: parties.agent — «وكيل ديزل اللي سجّله» (meta.js:267)، وأكواد الإحالة في codes.js.
// السطر بيتطبع في خانة بارزة، وبيكون فاضي لو مفيش وكيل مسجّل (مفيش سطر بفراغ).
function refLine(agent, code) {
  const a = String(agent == null ? '' : agent).replace(/\s+/g, ' ').trim().slice(0, 80);
  const c = String(code == null ? '' : code).trim().toUpperCase().slice(0, 24);
  if (!a && !c) return '';
  const parts = [];
  if (a) parts.push(a);
  if (c) parts.push('رقم الإحالة: ' + c);
  return 'سطر الإحالة — وكيل ديزل اللي سجّل العميل: ' + parts.join(' · ');
}
module.exports = { refLine };
