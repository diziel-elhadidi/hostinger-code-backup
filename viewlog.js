'use strict';
// viewlog.js — «من شاف إيه» (UJ-SC-06، 2026-12-22)
// فتح سجل حساس بيتسجل في جدول التدقيق (audit) كسطر view_record — ومن هنا بيظهر في /api/actlog
// (actlog.js بيقرا من نفس الجدول) وفي /api/audit، من غير أي تغيير في البيانات نفسها.
//
// القواعد:
//   • قراءة بس: الدالة بتكتب صف تدقيق وخلاص — مفيش أي تعديل على السجل اللي اتفتح.
//   • السجلات الحساسة بس (القايمة تحت) — مش كل راوت.
//   • تجميع ١٠ دقايق: نفس الشخص + نفس السجل جوّه النافذة = سطر واحد (مفيش تكرار يغرق السجل).
//   • أي فشل في التسجيل مابيوقفش الطلب — القراءة تكمل عادي.
const D = require('./db');

const SENSITIVE = ['drivers', 'parties', 'operations', 'employees', 'trucks', 'ledger', 'users'];
const WINDOW_MS = 10 * 60 * 1000;
// مسارات فرعية مش سجل بعينه (قوايم وملخصات) — مش مشاهدة سجل
const NOT_A_RECORD = ['stats', 'meta', 'list', 'search', 'summary', 'export', 'counts'];

const recent = new Map();

function isRecordRead(p, method) {
  if (String(method || '').toUpperCase() !== 'GET') return null;
  if (!Array.isArray(p) || p.length < 2) return null;
  const entity = String(p[0] || '').toLowerCase();
  const code = String(p[1] || '');
  if (!SENSITIVE.includes(entity) || !code) return null;
  if (NOT_A_RECORD.includes(code.toLowerCase())) return null;
  return { entity, code };
}

// بترجع true لو اتكتب سطر جديد، false لو متجمّع أو مش مشاهدة سجل
function note(u, p, method) {
  try {
    const rec = isRecordRead(p, method);
    if (!rec || !u || !u.username) return false;
    const key = String(u.username) + '|' + rec.entity + '|' + rec.code;
    const now = Date.now();
    const last = recent.get(key);
    if (last && now - last < WINDOW_MS) return false;
    recent.set(key, now);
    if (recent.size > 5000) recent.clear();
    D.audit(u.username, 'view_record', rec.entity, rec.code, { path: '/' + rec.entity + '/' + rec.code });
    return true;
  } catch (e) { return false; }
}

module.exports = { note, isRecordRead, SENSITIVE, WINDOW_MS };
