'use strict';
// DEC-045 (2026-12-13، أمر محمد عبر Main): سقوف اعتماد المصروفات حسب الدور.
// الحدود بتتقرأ من الإعدادات المالية (settings.expense_caps) — الكود فيه القيم الافتراضية بس،
// وأي تعديل بيمشي من الإعدادات وبيتسجل في audit لوحده. مصدر واحد للسقوف: الملف ده.
//   موظف عادي: مفيش اعتماد · مدير التشغيل: ٥٠٠٠ · مدير الحسابات: ٢٠٠٠٠ · مدير النظام/المالي: ١٠٠٠٠٠ · فوق كده: صاحب الحساب.
const D = require('./db');
const ROLES = require('./roles');
const DEFAULTS = { ops_mgr: 5000, acc_mgr: 20000, fin_mgr: 100000, admin: 100000 };
const LADDER = ['ops_mgr', 'acc_mgr', 'fin_mgr'];
const LABEL = { ops_mgr: 'مدير التشغيل', acc_mgr: 'مدير الحسابات', fin_mgr: 'المدير المالي', admin: 'مدير النظام', owner: 'صاحب الحساب' };

function limits() {
  const out = Object.assign({}, DEFAULTS);
  let s = null; try { s = (D.getSettings() || {}).expense_caps; } catch (e) { s = null; }
  if (s && typeof s === 'object' && !Array.isArray(s)) for (const k of Object.keys(DEFAULTS)) { const v = Number(s[k]); if (isFinite(v) && v >= 0) out[k] = v; }
  return out;
}

function tierOf(u) {
  if (!u) return null;
  const raw = String(u.role || '').toLowerCase();
  let v = {}; try { v = ROLES.view(u) || {}; } catch (e) { v = {}; }
  const base = String(v.role || raw);
  if (raw === 'ops_mgr' || (v.lead && base === 'operations')) return 'ops_mgr';
  if (raw === 'acc_mgr' || (v.lead && base === 'accountant')) return 'acc_mgr';
  if (base === 'fin_mgr' || raw === 'fin_mgr') return 'fin_mgr';
  if (base === 'admin' || raw === 'admin') return 'admin';
  return null;
}

function isOwner(u) { try { const P = require('./itperms'); return !!(P && typeof P.isOwner === 'function' && P.isOwner(u)); } catch (e) { return false; } }

function nextTier(t) { if (!t) return null; if (t === 'admin' || t === 'fin_mgr') return 'owner'; const i = LADDER.indexOf(t); if (i < 0) return null; return i + 1 < LADDER.length ? LADDER[i + 1] : 'owner'; }

const nf = (n) => Number(n || 0).toLocaleString('en-US');

function check(u, amount) {
  const amt = Number(amount) || 0;
  if (isOwner(u)) return { ok: true, cap: null, role: 'owner', msg: '' };
  const t = tierOf(u);
  if (!t) return { ok: false, cap: 0, role: null, escalate: null, msg: 'اعتماد المصروفات لمدير التشغيل ومدير الحسابات والمدير المالي ومدير النظام فقط' };
  const cap = Number(limits()[t]);
  if (amt <= cap) return { ok: true, cap, role: t, msg: '' };
  const to = nextTier(t);
  const who = to === 'owner' ? LABEL.owner : (LABEL[to] || to);
  return { ok: false, cap, role: t, escalate: to, msg: 'المبلغ ' + nf(amt) + ' أكبر من سقفك (' + nf(cap) + ') — الاعتماد بيطلع لـ' + who + '.' };
}

module.exports = { limits, tierOf, nextTier, check, isOwner, DEFAULTS, LADDER, LABEL };
