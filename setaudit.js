'use strict';
// setaudit.js — قراءة إعداد رجعت للافتراضي بتتسجل مرة واحدة لكل مفتاح (قرار main ٢٢ ديسمبر ٢٠٢٦)
// الافتراضي نفسه مقصود ومش عيب — العيب إنه صامت. اللي بيقرا السجل لازم يعرف إن بوابة
// قاعدة على الافتراضي مش على قرار مكتوب. وبنمرة واحدة لكل مفتاح عشان السجل مايتحوّلش لضجيج.
// المرة بتتحسب لكل عملية تشغيل: لو الإعداد اتظبط بعدين ورجع تاني للافتراضي، بتتسجل من جديد.
const seen = new Set();
function noteFallback(key, value) {
  const k = String(key || '');
  if (!k || seen.has(k)) return;
  seen.add(k);
  try { require('./db').audit('system', 'gate_default_used', 'settings', k, { value: String(value == null ? '' : value) }); } catch (e) { }
}
function noteSet(key) { const k = String(key || ''); if (k) seen.delete(k); }
function _reset() { seen.clear(); }
// 2026-12-23 (أمر main): /api/health محتاج يشوف المفاتيح اللي وقعت على الافتراضي.
// لو وكيل الفلوس بيضيف keys() كمان — نسخة واحدة بس تفضل (نفس الدالة).
function keys() { return Array.from(seen); }
module.exports = { noteFallback, noteSet, keys, _reset };
