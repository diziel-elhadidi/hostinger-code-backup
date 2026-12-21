'use strict';
// بند 481-ب: حسابات الـAI/الوكلاء ممنوعة من الدخول التفاعلي (كلمة سر أو جلسة متصفح).
// القايمة في الإعدادات ai_staff_block، والافتراضي بيغطي حسابات التشغيل الآلي المعروفة.
// ملاحظة مهمة: المنع على بوابة الدخول بس — مفاتيح الخدمة والـAPI بتاعة الوكلاء مش بتمر من هنا، فبتفضل شغالة.
const DEFAULT_BLOCK = ['aireports', 'agent01', 'agent02', 'agent03', 'agent04'];

function parseList(v) {
  if (v == null) return DEFAULT_BLOCK.slice();
  if (Array.isArray(v)) return v;
  const t = String(v).trim();
  if (!t) return [];
  try { const p = JSON.parse(t); if (Array.isArray(p)) return p; } catch (e) {}
  return t.split(/[,\n]/);
}

function list() {
  let v = null;
  try { v = require('./db').getSettings().ai_staff_block; } catch (e) { v = null; }
  return parseList(v).map((x) => String(x == null ? '' : x).trim().toLowerCase()).filter(Boolean);
}

function isBlocked(username) {
  const u = String(username == null ? '' : username).trim().toLowerCase();
  if (!u) return false;
  return list().includes(u);
}

module.exports = { DEFAULT_BLOCK, parseList, list, isBlocked };
