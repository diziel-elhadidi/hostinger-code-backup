'use strict';
// ============================================================================
// receiptlang.js — RECEIPT-LANG-RULES: الإيصال يطبع بلغة العميل بس، والملغى بيطبع بكلمة «ملغى».
//   القاعدة (نص البند): عربي لعميل عربي · والاتنين لو طلب إنجليزي · والملغى بكلمة «ملغى» في الحالتين.
//   المصدر الوحيد: الطرف (تفضيل المستخدم المرتبط بيه، وإلا تفضيل الطرف، وإلا عربي).
// ============================================================================
const D = require('./db');

const LABELS = {
  draft: { ar: 'مسودة', en: 'Draft' },
  pending: { ar: 'بانتظار الاعتماد', en: 'Pending approval' },
  approved: { ar: 'معتمد', en: 'Approved' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  void: { ar: 'ملغى', en: 'Void' },
};

function _prefLang(raw) {
  if (!raw) return null;
  try { const p = typeof raw === 'string' ? JSON.parse(raw) : raw; const v = String((p && p.lang) || '').toLowerCase(); if (v.startsWith('en')) return 'en'; if (v.startsWith('ar')) return 'ar'; } catch (e) { /* مش JSON */ }
  return null;
}

function langOf(partyCode) {
  const code = String(partyCode || '').trim();
  if (!code) return 'ar';
  try {
    const u = D.db.prepare('SELECT prefs FROM users WHERE party=? AND COALESCE(active,1)=1 ORDER BY id LIMIT 1').get(code);
    if (u) { const l = _prefLang(u.prefs); if (l) return l; }
  } catch (e) { /* قاعدة قديمة */ }
  try {
    const r = D.db.prepare('SELECT prefs FROM parties WHERE code=?').get(code);
    if (r) { const l = _prefLang(r.prefs); if (l) return l; }
  } catch (e) { /* نفس السبب */ }
  return 'ar';
}

function label(status, lang) {
  const key = String(status || '').trim();
  const L = LABELS[key] || { ar: key, en: key };
  const isVoid = key === 'void';
  const text = isVoid ? (lang === 'en' ? 'Void — ملغى' : 'ملغى')
    : lang === 'en' ? (L.en + ' — ' + L.ar) : L.ar;
  return { ar: L.ar, en: L.en, text, void: isVoid };
}

function stamp(status, partyCode) {
  const lang = langOf(partyCode);
  return { lang, status_label: label(status, lang) };
}

module.exports = { langOf, label, stamp, LABELS };
